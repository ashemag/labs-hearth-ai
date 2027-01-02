import { parseLinkedInUrl } from "@/lib/linkedin";
import { extractXUsername } from "@/lib/x/username";
import { badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { getOwnedContact } from "./contacts/read";
import { loadLinkedInProfile, saveLinkedInProfile } from "./contacts/linkedin";
import { loadXProfile, saveXProfile } from "./x-profile";

export async function linkLinkedInProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    { peopleId, linkedInUrl }: { peopleId: number; linkedInUrl: string }
) {
    const raw = linkedInUrl.trim();
    const address = parseLinkedInUrl(/^\/?[a-z0-9_-]+$/i.test(raw) ? `linkedin.com/in/${raw.replace(/^\//, "")}` : raw);
    if (!address) badRequest("Invalid LinkedIn URL format");

    await getOwnedContact(supabase, userId, peopleId);
    const { data: existing, error } = await supabase
        .from("people_linkedin_profiles")
        .select("id, linkedin_url, profile_image_url, headline, location")
        .eq("people_id", peopleId)
        .eq("user_id", userId)
        .maybeSingle();
    if (error) serverError("Could not load this contact’s LinkedIn profile.");

    const account = await loadLinkedInProfile(supabase, userId, address, peopleId);
    return saveLinkedInProfile(supabase, userId, peopleId, account, existing ?? undefined);
}

export async function unlinkLinkedInProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    peopleId: number
) {
    const { error } = await supabase
        .from("people_linkedin_profiles")
        .delete()
        .eq("people_id", peopleId)
        .eq("user_id", userId);

    if (error) {
        console.error("Error deleting LinkedIn profile:", error);
        serverError("Failed to unlink LinkedIn profile");
    }
}

export async function linkXProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { peopleId: number; handle: string }
) {
    const username = extractXUsername(input.handle);
    if (!username) badRequest("Invalid X handle or URL");
    const person = await getOwnedContact(supabase, userId, input.peopleId);
    const account = await loadXProfile(supabase, userId, username, person.id);
    const { data: existingProfile, error: existingError } = await supabase
        .from("people_x_profiles")
        .select("id")
        .eq("people_id", input.peopleId)
        .eq("user_id", userId)
        .maybeSingle();
    if (existingError) serverError("Could not load this contact’s X profile.");

    return saveXProfile(supabase, userId, person, account, existingProfile?.id);
}

export async function unlinkXProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    peopleId: number
) {
    const { error } = await supabase
        .from("people_x_profiles")
        .delete()
        .eq("people_id", peopleId)
        .eq("user_id", userId);

    if (error) {
        console.error("Error deleting X profile:", error);
        serverError("Failed to unlink X profile");
    }
}
