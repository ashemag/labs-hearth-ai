import { optionalNoteEmbedding } from "@/lib/embeddings";
import { extractStoragePath } from "@/lib/storage-urls";
import type { Contact } from "@/features/rolodex/types";
import { downloadAndStoreContactProfileImage } from "@/lib/profile-image-import";
import { ApiError, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { insertPerson, rollbackNewPerson } from "../contacts/create";
import { findUnlinkedPerson } from "../contacts/lookup";

type Provider = "x" | "linkedin";
type MatchingProfile = { id: number; people_id: number; updated_at: string; profile_image_url: string | null };
type ImportData = {
    source: Provider;
    match?: MatchingProfile;
    name?: string | null;
    displayName: string;
    image?: string | null;
    bio?: string | null;
    location?: string | null;
    website?: string | null;
    note?: string | null;
    automaticNote?: string | null;
    fields: Record<string, string | null | undefined>;
};

const providers = {
    x: { table: "people_x_profiles", columns: "username, display_name, bio, profile_image_url, location" },
    linkedin: { table: "people_linkedin_profiles", columns: "linkedin_url, profile_image_url, headline, location" },
} as const;

async function importProfile(
    supabase: ServerSupabaseClient, userId: string, peopleId: number, input: ImportData, photo: string | null
) {
    const { table, columns } = providers[input.source];
    const { match, fields } = input;
    const profiles = supabase.from(table);
    const values = { ...fields, profile_image_url: photo || undefined, last_synced_at: new Date().toISOString() };
    const write = match
        ? profiles.update(values)
            .eq("id", match.id).eq("user_id", userId).eq("people_id", peopleId).eq("updated_at", match.updated_at)
        : profiles.insert({ ...values, user_id: userId, people_id: peopleId });
    const { data, error } = await write.select(columns).maybeSingle();
    if (error?.code === "23505" || (!error && !data)) {
        throw new ApiError("The profile changed during import. Try again.", 409);
    }
    if (error) serverError("Failed to save imported profile");
    return data;
}

const personColumns = "id, name, created_at, custom_profile_image_url, custom_bio, custom_location, website_url";
type ImportedPerson = Pick<Contact, "id" | "name" | "created_at" | "custom_bio" | "custom_location" | "custom_profile_image_url" | "website_url">;

async function fillMissingDetails(
    supabase: ServerSupabaseClient, userId: string, peopleId: number, input: ImportData, photo: string | null
) {
    const { data, error } = await supabase.from("people").select(personColumns)
        .eq("user_id", userId).eq("id", peopleId).single();
    if (error) serverError("Failed to read imported contact");
    const person = data as ImportedPerson;
    const updates: Record<string, string> = {};
    if (!person.custom_bio && input.bio) updates.custom_bio = input.bio;
    if (!person.custom_location && input.location) updates.custom_location = input.location;
    // Refresh the avatar only if it still follows this provider's cached photo.
    // Compare paths because private image URLs may carry different timestamps.
    const previous = extractStoragePath(input.match?.profile_image_url, "contact-images");
    const followsProvider = previous && previous === extractStoragePath(person.custom_profile_image_url, "contact-images");
    if (photo && (!person.custom_profile_image_url || followsProvider)) updates.custom_profile_image_url = photo;
    if (!person.website_url && input.website) updates.website_url = input.website;
    if (Object.keys(updates).length === 0) return person;

    // Don't overwrite a manual edit made after this read.
    const write = supabase.from("people").update(updates).eq("user_id", userId).eq("id", peopleId);
    for (const column of ["custom_bio", "custom_location", "custom_profile_image_url", "website_url"] as const) {
        if (!(column in updates)) continue;
        if (data[column] === null) write.is(column, null);
        else write.eq(column, data[column]);
    }
    const { data: saved, error: updateError } = await write.select(personColumns).maybeSingle();
    if (updateError) serverError("Failed to update imported contact");
    if (!saved) throw new ApiError("This contact changed during import. Try again.", 409);
    return saved as ImportedPerson;
}

async function addWebsite(supabase: ServerSupabaseClient, userId: string, peopleId: number, url: string) {
    const { data, error } = await supabase.from("people_websites").select("id")
        .eq("user_id", userId).eq("people_id", peopleId).eq("url", url).limit(1);
    if (error) serverError("Failed to check imported website");
    if (data.length) return;
    const { error: insertError } = await supabase.from("people_websites")
        .insert({ user_id: userId, people_id: peopleId, url });
    if (insertError) serverError("Failed to save imported website");
}

async function addNotes(supabase: ServerSupabaseClient, userId: string, peopleId: number, input: ImportData) {
    const notes = [];
    const owner = { user_id: userId, people_id: peopleId };
    if (input.automaticNote) {
        notes.push({ ...owner, note: input.automaticNote, source_type: "auto", embedding: null });
    }
    if (input.note) {
        notes.push({ ...owner, note: input.note, source_type: "rolodex", embedding: await optionalNoteEmbedding(input.note) });
    }
    if (!notes.length) return;
    const { error } = await supabase.from("people_notes").insert(notes);
    if (error) serverError("Profile saved, but the notes could not be saved. Please retry.");
}

async function discardVersionedImage(
    supabase: ServerSupabaseClient, userId: string, peopleId: number, source: Provider, url?: string | null
) {
    const path = extractStoragePath(url, "contact-images");
    const prefix = `${userId}/${peopleId}/${source}_profile-`;
    if (!path?.startsWith(prefix) || !/^[a-f0-9-]{36}\.(?:jpg|png|gif|webp)$/.test(path.slice(prefix.length))) return;
    const { error } = await supabase.storage.from("contact-images").remove([path]);
    if (error) console.error("Could not remove unused imported photo");
}

export async function importContact(supabase: ServerSupabaseClient, userId: string, input: ImportData) {
    const existingId = input.match?.people_id ?? await findUnlinkedPerson(supabase, userId, input.name, input.source);
    const peopleId = existingId ?? (await insertPerson(supabase, userId, input.displayName)).id;
    const photo = await downloadAndStoreContactProfileImage(supabase, userId, peopleId, input.image, input.source, "versioned");
    let profile;
    try {
        profile = await importProfile(supabase, userId, peopleId, input, photo);
    } catch (error) {
        // A conflict guarantees the staged file was not linked. A transport
        // failure can be ambiguous, so don't remove a potentially active file.
        if (error instanceof ApiError && error.status === 409) {
            await discardVersionedImage(supabase, userId, peopleId, input.source, photo);
        }
        if (!existingId) await rollbackNewPerson(supabase, userId, peopleId);
        throw error;
    }

    const person = await fillMissingDetails(supabase, userId, peopleId, input, photo);
    if (photo) await discardVersionedImage(supabase, userId, peopleId, input.source, input.match?.profile_image_url);
    if (input.website) await addWebsite(supabase, userId, peopleId, input.website);
    await addNotes(supabase, userId, peopleId, input);
    return {
        success: true,
        isNew: !existingId,
        contact: {
            id: person.id, name: person.name, created_at: person.created_at,
            custom_profile_image_url: person.custom_profile_image_url,
            custom_bio: person.custom_bio, custom_location: person.custom_location,
            [`${input.source}_profile`]: profile,
        },
    };
}
