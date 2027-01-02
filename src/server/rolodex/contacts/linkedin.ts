import { fetchLinkedInProfile, parseLinkedInUrl } from "@/lib/linkedin";
import type { LinkedInProfile } from "@/features/rolodex/types";
import { normalizeLocation } from "@/lib/location/normalize";
import { ApiError, serverError, type ServerSupabaseClient } from "@/server/api/route";

type LinkedInAddress = NonNullable<ReturnType<typeof parseLinkedInUrl>>;

export async function findLinkedInProfile(supabase: ServerSupabaseClient, userId: string, address: LinkedInAddress) {
    // Legacy imports may store the international slug literally or URL-encoded.
    const encoded = encodeURI(address.path);
    const path = encoded === address.path ? address.path : `(${address.path}|${encoded})`;
    // Older imports use different subdomains, slash suffixes and tracking parameters.
    // Match a complete profile segment, so "sam" never selects "sam-jones".
    const { data, error } = await supabase
        .from("people_linkedin_profiles")
        .select("id, people_id, updated_at, profile_image_url")
        .eq("user_id", userId)
        .regexIMatch("linkedin_url", `^(https?://)?([a-z0-9-]+\\.)?linkedin\\.com/${path}([/?#]|$)`)
        .limit(2);

    if (error) serverError("Could not check existing LinkedIn profiles.");
    if (data.length === 2 && data[0].people_id !== data[1].people_id) {
        throw new ApiError("More than one contact has this LinkedIn profile.", 409);
    }
    return data[0] as { id: number; people_id: number; updated_at: string; profile_image_url: string | null } | undefined;
}

async function checkAvailable(
    supabase: ServerSupabaseClient,
    userId: string,
    address: LinkedInAddress,
    currentContact?: number
) {
    const id = (await findLinkedInProfile(supabase, userId, address))?.people_id;
    if (id === undefined || id === currentContact) return;
    const message = currentContact ? "This LinkedIn profile is already linked to another contact." : "Contact already exists";
    throw new ApiError(message, 409, { error: message, existing: true, contact_id: id });
}

export async function loadLinkedInProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    address: LinkedInAddress,
    currentContact?: number
) {
    await checkAvailable(supabase, userId, address, currentContact);
    // Company links are supported, but only personal profiles have a lookup.
    const result = address.path.startsWith("in/")
        ? await fetchLinkedInProfile(address.url)
        : null;
    if (!result && !currentContact) throw new ApiError("Could not fetch LinkedIn profile. Please try again.", 404);

    return {
        address,
        name: result?.fullName || address.path.split("/")[1],
        profile: {
            linkedin_url: address.url,
            profile_image_url: result?.profileImageUrl ?? null,
            headline: result?.headline ?? null,
            location: normalizeLocation(result?.location),
        },
    };
}

type ExistingProfile = LinkedInProfile & { id: number };

export async function saveLinkedInProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    contactId: number,
    { address, profile }: Awaited<ReturnType<typeof loadLinkedInProfile>>,
    existing?: ExistingProfile
) {
    // A provider outage on refresh must not erase previously imported data.
    const previous = existing && parseLinkedInUrl(existing.linkedin_url)?.path === address.path ? existing : null;
    const fields = {
        linkedin_url: profile.linkedin_url,
        profile_image_url: profile.profile_image_url ?? previous?.profile_image_url ?? null,
        headline: profile.headline ?? previous?.headline ?? null,
        location: profile.location ?? previous?.location ?? null,
    };
    const profiles = supabase.from("people_linkedin_profiles");
    const write = existing
        ? profiles.update(fields).eq("id", existing.id).eq("user_id", userId).eq("people_id", contactId)
        : profiles.insert({ ...fields, user_id: userId, people_id: contactId });
    const { data, error } = await write.select("id").maybeSingle();
    if (error?.code === "23505") {
        await checkAvailable(supabase, userId, address, existing ? contactId : undefined);
        throw new ApiError("This LinkedIn profile has changed. Refresh and try again.", 409);
    }
    if (error) serverError("Failed to link LinkedIn profile");
    if (!data) throw new ApiError("This LinkedIn profile has changed. Refresh and try again.", 409);
    return fields;
}
