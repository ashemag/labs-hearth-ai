import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchLinkedInProfile, extractLinkedInUsername } from "@/lib/linkedin";
import { normalizeLocation } from "@/lib/location/normalize";
import { downloadAndStoreContactProfileImage } from "@/lib/profile-image-import";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { extractXUsername } from "@/lib/x";
import { loadXProfile } from "@/server/rolodex/x-profile";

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

    console.log(`[LinkedIn] Enriching profile for contact ${input.peopleId}: ${cleanUrl}`);
    const profileData = await fetchLinkedInProfile(cleanUrl);
    const username = extractLinkedInUsername(cleanUrl);

    console.log("[LinkedIn] Enrichment result:", {
        username,
        hasName: !!profileData?.fullName,
        hasHeadline: !!profileData?.headline,
        hasLocation: !!profileData?.location,
        hasImage: !!profileData?.profileImageUrl,
    });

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

    console.log(`Linked LinkedIn profile to contact ${input.peopleId}`, {
        hasAvatar: !!profileData?.profileImageUrl,
        hasHeadline: !!profileData?.headline,
        hasLocation: !!profileData?.location,
    });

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

    console.log(`Unlinked LinkedIn profile from contact ${peopleId}`);
}

export async function linkXProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { peopleId: number; handle: string }
) {
    const username = extractXUsername(input.handle);
    if (!username) badRequest("Invalid X handle or URL");
    const person = await assertOwnedContact(supabase, userId, input.peopleId);
    const { xUserId, profile } = await loadXProfile(userId, username);

    const { data: duplicate, error: lookupError } = await supabase
        .from("people_x_profiles")
        .select("people_id")
        .eq("user_id", userId)
        .eq("x_user_id", xUserId)
        .neq("people_id", input.peopleId)
        .maybeSingle();
    if (lookupError) serverError("Could not check existing X profiles.");
    if (duplicate) throw new ApiError("This X profile is already linked to another contact.", 409);

    const uploadedImageUrl = await downloadAndStoreContactProfileImage(
        supabase as SupabaseClient,
        userId,
        person.id,
        profile.profile_image_url,
        "x"
    );

    if (uploadedImageUrl) {
        profile.profile_image_url = uploadedImageUrl;

        if (!person.custom_profile_image_url) {
            await supabase
                .from("people")
                .update({ custom_profile_image_url: uploadedImageUrl })
                .eq("id", input.peopleId)
                .eq("user_id", userId);
        }
    }

    const { data: existingProfile, error: existingError } = await supabase
        .from("people_x_profiles")
        .select("id")
        .eq("people_id", input.peopleId)
        .eq("user_id", userId)
        .maybeSingle();
    if (existingError) serverError("Could not load this contact’s X profile.");

    const profilePayload = {
        x_user_id: xUserId,
        ...profile,
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
    };

    const result = existingProfile
        ? await supabase
            .from("people_x_profiles")
            .update(profilePayload)
            .eq("id", existingProfile.id)
            .eq("user_id", userId)
        : await supabase
            .from("people_x_profiles")
            .insert({
                user_id: userId,
                people_id: input.peopleId,
                ...profilePayload,
            });

    if (result.error) {
        console.error(existingProfile ? "Error updating X profile:" : "Error creating X profile:", result.error);
        serverError(existingProfile ? "Failed to update X profile" : "Failed to link X profile");
    }

    return {
        custom_profile_image_url: person.custom_profile_image_url || uploadedImageUrl || null,
        x_profile: profile,
    };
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

    console.log(`Unlinked X profile from contact ${peopleId}`);
}
