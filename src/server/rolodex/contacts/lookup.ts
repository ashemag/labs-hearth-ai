import { extractXUsername } from "@/lib/x/username";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { parseLinkedInUrl } from "@/lib/linkedin";
import { findLinkedInProfile } from "./linkedin";

export async function findContactByName(supabase: ServerSupabaseClient, userId: string, name: string) {
    // Do not let names containing SQL wildcards or an asterisk match other contacts.
    const literal = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const { data, error } = await supabase
        .from("people")
        .select("id")
        .eq("user_id", userId)
        .regexIMatch("name", `^${literal}$`)
        .limit(2);

    if (error) serverError("Could not check existing contacts.");
    // A name alone cannot identify a person when two contacts share it.
    return data.length === 1 ? data[0].id as number : undefined;
}

// A name match can enrich a contact with no profile. Never replace a different
// person's profile simply because the two people have the same name.
export async function findUnlinkedPerson(
    supabase: ServerSupabaseClient, userId: string, name: string | null | undefined, source: "linkedin" | "x"
) {
    if (!name) return;
    const id = await findContactByName(supabase, userId, name);
    if (!id) return;
    const { data, error } = await supabase.from(source === "x" ? "people_x_profiles" : "people_linkedin_profiles")
        .select("id").eq("user_id", userId).eq("people_id", id).limit(1);
    if (error) serverError("Could not check existing profiles");
    return data.length === 0 ? id : undefined;
}

export async function findXProfile(supabase: ServerSupabaseClient, userId: string, username: string) {
    const { data, error } = await supabase
        .from("people_x_profiles")
        .select("id, people_id, updated_at, profile_image_url")
        .eq("user_id", userId)
        .eq("username", username)
        .limit(2);
    if (error) serverError("Could not check existing X profiles.");
    if (data.length > 1) throw new ApiError("More than one contact has this X profile.", 409);
    return data[0] as { id: number; people_id: number; updated_at: string; profile_image_url: string | null } | undefined;
}

export async function checkContactExists(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { name?: string | null; linkedinUrl?: string | null; xUsername?: string | null }
) {
    if (input.xUsername) {
        const username = extractXUsername(input.xUsername);
        if (!username) badRequest("Invalid X handle or URL");
        const data = await findXProfile(supabase, userId, username);
        if (data) return { exists: true, contactId: data.people_id, matchedBy: "x" };
    }

    const address = input.linkedinUrl && parseLinkedInUrl(input.linkedinUrl);
    if (address) {
        const contactId = (await findLinkedInProfile(supabase, userId, address))?.people_id;
        if (contactId) return { exists: true, contactId, matchedBy: "linkedin" };
    }

    if (input.name?.trim()) {
        const source = address ? "linkedin" : input.xUsername ? "x" : null;
        const contactId = source
            ? await findUnlinkedPerson(supabase, userId, input.name, source)
            : await findContactByName(supabase, userId, input.name);
        if (contactId) return { exists: true, contactId, matchedBy: "name" };
    }

    return { exists: false };
}
