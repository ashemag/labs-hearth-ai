import { normalizeLocation } from "@/lib/location/normalize";
import { downloadAndStoreContactProfileImage } from "@/lib/profile-image-import";
import { fetchXProfile } from "@/lib/x";
import { ApiError, serverError, type ServerSupabaseClient } from "@/server/api/route";

const joinedDatePattern = /^Joined\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i;

function normalizeComparable(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function sanitizeXBio(rawBio: string | null | undefined, rawLocation?: string | null) {
    if (typeof rawBio !== "string") return null;

    const bio = rawBio?.replace(/\s+/g, " ").trim();
    if (!bio) return null;

    const location = rawLocation?.trim();
    if (location && normalizeComparable(bio) === normalizeComparable(location)) {
        return null;
    }

    const lines = rawBio
        .split(/\r?\n/)
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .filter((line) => {
            if (joinedDatePattern.test(line)) return false;
            return !location || normalizeComparable(line) !== normalizeComparable(location);
        });

    const cleaned = (lines.length > 0 ? lines.join(" ") : bio).trim();
    if (!cleaned || joinedDatePattern.test(cleaned)) return null;

    if (location) {
        const comparableLocation = normalizeComparable(location);
        const comparableCleaned = normalizeComparable(cleaned);
        if (comparableCleaned.startsWith(comparableLocation)) {
            const remainder = cleaned.slice(location.length).replace(/^[\s,;:|/-]+/, "").trim();
            if (!remainder || joinedDatePattern.test(remainder)) {
                return null;
            }
        }
    }

    return cleaned;
}

async function checkXProfileAvailable(
    supabase: ServerSupabaseClient,
    userId: string,
    column: "username" | "x_user_id",
    value: string,
    currentContact?: number
) {
    let query = supabase.from("people_x_profiles").select("people_id").eq("user_id", userId).eq(column, value);
    if (currentContact) query = query.neq("people_id", currentContact);
    const { data, error } = await query.limit(1).maybeSingle();
    if (error) serverError("Could not check existing X profiles.");
    if (!data) return;

    const message = currentContact ? "This X profile is already linked to another contact." : "Contact already exists";
    throw new ApiError(message, 409, { error: message, existing: true, contact_id: data.people_id });
}

export async function loadXProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    username: string,
    currentContact?: number
) {
    // Older imports have synthetic IDs. Match their handle before spending X credits.
    await checkXProfileAvailable(supabase, userId, "username", username, currentContact);
    const user = await fetchXProfile(userId, username);
    // A renamed account can still belong to an existing contact.
    await checkXProfileAvailable(supabase, userId, "x_user_id", user.id, currentContact);
    return {
        xUserId: user.id,
        profile: {
            username: user.username.toLowerCase(),
            display_name: user.name || user.username,
            bio: sanitizeXBio(user.description, user.location),
            location: normalizeLocation(user.location),
            profile_image_url: user.profile_image_url?.startsWith("https://pbs.twimg.com/")
                ? user.profile_image_url.replace("_normal.", "_400x400.")
                : null,
            followers_count: user.public_metrics?.followers_count ?? null,
            following_count: user.public_metrics?.following_count ?? null,
            verified: user.verified ?? false,
            website_url: user.url && /^https?:\/\//i.test(user.url) ? user.url : null,
        },
    };
}

type Contact = { id: number; custom_profile_image_url: string | null };
type XAccount = Awaited<ReturnType<typeof loadXProfile>>;

export async function saveXProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    person: Contact,
    { xUserId, profile }: XAccount,
    existingProfileId?: number
) {
    const fields = { ...profile, x_user_id: xUserId, last_synced_at: new Date().toISOString() };
    const profiles = supabase.from("people_x_profiles");
    const write = existingProfileId
        ? profiles.update(fields).eq("id", existingProfileId).eq("user_id", userId).eq("people_id", person.id)
        : profiles.insert({ ...fields, user_id: userId, people_id: person.id });
    const { error } = await write.select("id").single();
    if (error) {
        // A simultaneous import can win the unique (user_id, x_user_id) constraint.
        if (error.code === "23505") {
            await checkXProfileAvailable(supabase, userId, "x_user_id", xUserId, person.id);
        }
        serverError("Failed to link X profile");
    }

    // Only cache an avatar after the link succeeds. The remote URL remains
    // usable if downloading or storing the image fails.
    const linked = { custom_profile_image_url: person.custom_profile_image_url, x_profile: profile };
    const uploaded = await downloadAndStoreContactProfileImage(
        supabase, userId, person.id, profile.profile_image_url, "x"
    );
    if (!uploaded) return linked;

    const { data } = await supabase.from("people_x_profiles")
        .update({ profile_image_url: uploaded })
        .eq("user_id", userId)
        .eq("people_id", person.id)
        .eq("x_user_id", xUserId)
        .select("id")
        .maybeSingle();
    if (!data) return linked;
    linked.x_profile.profile_image_url = uploaded;
    if (person.custom_profile_image_url) return linked;

    const { data: updated } = await supabase.from("people")
        .update({ custom_profile_image_url: uploaded })
        .eq("id", person.id)
        .eq("user_id", userId)
        .is("custom_profile_image_url", null)
        .select("id")
        .maybeSingle();
    if (updated) linked.custom_profile_image_url = uploaded;
    return linked;
}
