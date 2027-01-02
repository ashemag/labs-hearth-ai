import type { Contact, LinkedInProfile, XProfile } from "@/features/rolodex/types";
import { normalizePrivateMediaUrl } from "@/lib/storage-urls";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";

type Person = Pick<Contact, "id" | "name" | "created_at">;

// The creation path only has the new row. Joined reads use the same API shape.
type PersonRecord = Person & Partial<Pick<Contact,
    "custom_profile_image_url" | "custom_bio" | "custom_location" | "website_url" | "hidden" | "last_touchpoint"
>> & {
    people_x_profiles?: XProfile[];
    people_linkedin_profiles?: LinkedInProfile[];
    people_notes?: Contact["notes"];
    people_touchpoints?: Contact["touchpoints"];
    people_calendar_events?: Contact["calendar_events"];
    people_websites?: Contact["websites"];
    people_compliments?: Contact["compliments"];
    people_contact_info?: Contact["contact_info"];
};

const contactColumns = `
    id, name, created_at, custom_profile_image_url, custom_bio, custom_location, website_url, hidden, last_touchpoint,
    people_x_profiles (
        username, display_name, bio, profile_image_url, followers_count, following_count, verified, website_url, location
    ),
    people_linkedin_profiles (linkedin_url, profile_image_url, headline, location),
    people_notes (id, note, created_at, source_type, calendar_event_id),
    people_touchpoints (id, created_at),
    people_calendar_events (
        id, event_title, event_start, event_end, event_location, attendee_email, attendee_name, created_at
    ),
    people_websites (id, url, created_at),
    people_compliments (id, compliment, context, received_at, created_at),
    people_contact_info (id, type, value, created_at)
`;

function profileWithPrivateImage<T extends XProfile | LinkedInProfile>(profile: T | undefined) {
    return profile ? {
        ...profile,
        profile_image_url: normalizePrivateMediaUrl(profile.profile_image_url, "contact-images"),
    } : null;
}

function oldestFirst(a: { created_at: string }, b: { created_at: string }) {
    return Date.parse(a.created_at) - Date.parse(b.created_at);
}

function newestFirst(a: { created_at: string }, b: { created_at: string }) {
    return oldestFirst(b, a);
}

export function toContact(person: PersonRecord): Contact {
    return {
        id: person.id,
        name: person.name,
        created_at: person.created_at,
        custom_profile_image_url: normalizePrivateMediaUrl(person.custom_profile_image_url, "contact-images"),
        custom_bio: person.custom_bio || null,
        custom_location: person.custom_location || null,
        website_url: person.website_url || null,
        hidden: person.hidden ?? false,
        last_touchpoint: person.last_touchpoint || null,
        x_profile: profileWithPrivateImage(person.people_x_profiles?.[0]),
        linkedin_profile: profileWithPrivateImage(person.people_linkedin_profiles?.[0]),
        notes: [...(person.people_notes ?? [])].sort(newestFirst),
        touchpoints: [...(person.people_touchpoints ?? [])].sort(newestFirst),
        calendar_events: [...(person.people_calendar_events ?? [])].sort((a, b) =>
            Date.parse(b.event_start) - Date.parse(a.event_start)
        ),
        websites: [...(person.people_websites ?? [])].sort(oldestFirst),
        compliments: [...(person.people_compliments ?? [])].sort(newestFirst),
        contact_info: [...(person.people_contact_info ?? [])].sort(oldestFirst),
    };
}

export function contactPage(query: URLSearchParams) {
    const limit = Number(query.get("limit") || 500);
    const offset = Number(query.get("offset") || 0);
    if (!Number.isSafeInteger(limit) || limit < 1) badRequest("Invalid limit");
    if (!Number.isSafeInteger(offset) || offset < 0) badRequest("Invalid offset");
    return { limit: Math.min(limit, 1000), offset };
}

export async function listContacts(
    supabase: ServerSupabaseClient,
    userId: string,
    { limit, offset }: { limit: number; offset: number }
) {
    const { data, error } = await supabase
        .from("people")
        .select(contactColumns)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + limit - 1);

    if (error) serverError("Failed to fetch contacts");
    return (data as PersonRecord[]).map(toContact);
}

export async function getOwnedContact(supabase: ServerSupabaseClient, userId: string, contactId: number) {
    const { data, error } = await supabase
        .from("people")
        .select("id, name, custom_profile_image_url")
        .eq("id", contactId)
        .eq("user_id", userId)
        .maybeSingle();

    if (error) serverError("Failed to check contact");
    if (!data) throw new ApiError("Contact not found", 404);
    return data as Pick<Contact, "id" | "name" | "custom_profile_image_url">;
}
