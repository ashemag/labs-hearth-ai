import type { Contact } from "@/features/rolodex/types";
import { parseLinkedInUrl } from "@/lib/linkedin";
import { extractXUsername } from "@/lib/x/username";
import { badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { loadXProfile, saveXProfile } from "../x-profile";
import { loadLinkedInProfile, saveLinkedInProfile } from "./linkedin";
import { toContact } from "./read";

type NewPerson = Pick<Contact, "id" | "name" | "created_at" | "custom_profile_image_url">;

export async function insertPerson(supabase: ServerSupabaseClient, userId: string, name: string): Promise<NewPerson> {
    const { data, error } = await supabase
        .from("people")
        .insert({ user_id: userId, name })
        .select("id, name, created_at, custom_profile_image_url")
        .single();
    if (error) serverError("Failed to create contact");
    return data;
}

// Only roll back a newly created person whose initial profile failed to link.
// Existing contacts and their notes, lists, and memberships must never be deleted.
export async function rollbackNewPerson(supabase: ServerSupabaseClient, userId: string, contactId: number) {
    const { error } = await supabase.from("people").delete().eq("id", contactId).eq("user_id", userId);
    if (error) console.error("Could not roll back contact creation", error.code);
}

async function loadAccount(supabase: ServerSupabaseClient, userId: string, handle: string) {
    const address = parseLinkedInUrl(handle);
    if (address) return loadLinkedInProfile(supabase, userId, address);
    const username = extractXUsername(handle);
    if (!username) badRequest("Invalid X handle or URL");
    return loadXProfile(supabase, userId, username);
}

export async function createContact(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { handle?: string; name?: string }
): Promise<Contact> {
    const handle = input.handle?.trim();
    if (!handle) {
        const name = input.name?.trim();
        if (!name) badRequest("Name or social profile is required");
        return toContact(await insertPerson(supabase, userId, name));
    }

    // Check duplicates and complete the provider lookup before creating anything.
    const account = await loadAccount(supabase, userId, handle);
    const name = "xUserId" in account ? account.profile.display_name : account.name;
    const person = await insertPerson(supabase, userId, name);
    try {
        const linked = "xUserId" in account
            ? await saveXProfile(supabase, userId, person, account)
            : { linkedin_profile: await saveLinkedInProfile(supabase, userId, person.id, account) };
        return { ...toContact(person), ...linked };
    } catch (error) {
        await rollbackNewPerson(supabase, userId, person.id);
        throw error;
    }
}
