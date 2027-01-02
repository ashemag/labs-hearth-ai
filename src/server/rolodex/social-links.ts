import { fetchLinkedInProfile } from "@/lib/linkedin";
import { normalizeLocation } from "@/lib/location/normalize";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { extractXUsername } from "@/lib/x";
import { loadXProfile, saveXProfile } from "@/server/rolodex/x-profile";

function normalizeLinkedInUrl(input: string) {
    let cleanUrl = input.trim();

    if (!cleanUrl.includes("linkedin.com")) {
        cleanUrl = `https://www.linkedin.com/in/${cleanUrl.replace(/^\/+/, "")}`;
    } else if (!cleanUrl.startsWith("http")) {
        cleanUrl = `https://${cleanUrl}`;
    }

    if (!cleanUrl.match(/linkedin\.com\/(in|company)\/[a-zA-Z0-9_-]+/)) {
        badRequest("Invalid LinkedIn URL format");
    }

    return cleanUrl;
}

async function assertOwnedContact(
    supabase: ServerSupabaseClient,
    userId: string,
    peopleId: number
) {
    const { data: person, error } = await supabase
        .from("people")
        .select("id, name, custom_profile_image_url")
        .eq("id", peopleId)
        .eq("user_id", userId)
        .single();

    if (error || !person) {
        throw new ApiError("Contact not found", 404);
    }

    return person;
}

export async function linkLinkedInProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { peopleId: number; linkedInUrl: string }
) {
    const cleanUrl = normalizeLinkedInUrl(input.linkedInUrl);
    await assertOwnedContact(supabase, userId, input.peopleId);

    const profileData = await fetchLinkedInProfile(cleanUrl);

    await supabase
        .from("people_linkedin_profiles")
        .delete()
        .eq("people_id", input.peopleId)
        .eq("user_id", userId);

    const { data: linkedinProfile, error } = await supabase
        .from("people_linkedin_profiles")
        .insert({
            user_id: userId,
            people_id: input.peopleId,
            linkedin_url: profileData?.linkedinUrl || cleanUrl,
            profile_image_url: profileData?.profileImageUrl || null,
            headline: profileData?.headline || null,
            location: normalizeLocation(profileData?.location),
        })
        .select()
        .single();

    if (error) {
        console.error("Error creating LinkedIn profile:", error);
        serverError("Failed to link LinkedIn profile");
    }

    return {
        linkedin_url: linkedinProfile.linkedin_url,
        profile_image_url: linkedinProfile.profile_image_url,
        headline: linkedinProfile.headline,
        location: linkedinProfile.location,
    };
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
    const person = await assertOwnedContact(supabase, userId, input.peopleId);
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
