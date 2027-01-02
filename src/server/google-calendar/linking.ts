import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { getOwnedContact } from "@/server/rolodex/contacts/read";
import { rollbackNewPerson } from "@/server/rolodex/contacts/create";
import { emailKey, exactEmail } from "./attendees";

type Match = { attendeeEmail: string; peopleId: number };

async function updateLatestTouchpoint(
    supabase: ServerSupabaseClient,
    userId: string,
    peopleId: number
) {
    const { data: latestEvent } = await supabase
        .from("people_calendar_events")
        .select("event_start")
        .eq("user_id", userId)
        .eq("people_id", peopleId)
        .lte("event_start", new Date().toISOString())
        .order("event_start", { ascending: false })
        .limit(1)
        .single();

    if (!latestEvent) return;

    await supabase
        .from("people")
        .update({ last_touchpoint: latestEvent.event_start })
        .eq("id", peopleId)
        .eq("user_id", userId)
        .or("last_touchpoint.is.null,last_touchpoint.lt." + latestEvent.event_start);
}

export async function linkUnmatchedEvents(supabase: ServerSupabaseClient, userId: string, input: Match) {
    const { error, count } = await supabase
        .from("people_calendar_events")
        .update({ people_id: input.peopleId, updated_at: new Date().toISOString() }, { count: "exact" })
        .eq("user_id", userId)
        .regexIMatch("attendee_email", exactEmail(input.attendeeEmail))
        .is("people_id", null);
    if (error) serverError("Email saved. Could not link calendar events. Retry the match with this contact.");
    if (count) await updateLatestTouchpoint(supabase, userId, input.peopleId);
    return count || 0;
}

function contactsWithEmail(supabase: ServerSupabaseClient, userId: string, email: string) {
    return supabase.from("people_contact_info")
        .select("people_id")
        .eq("user_id", userId)
        .eq("type", "email")
        .regexIMatch("value", exactEmail(email));
}

export async function linkAttendeeToContact(supabase: ServerSupabaseClient, userId: string, input: Match) {
    const email = emailKey(input.attendeeEmail);
    if (!email) badRequest("An attendee email is required");
    await getOwnedContact(supabase, userId, input.peopleId);
    const { data, error } = await contactsWithEmail(supabase, userId, email).eq("people_id", input.peopleId).limit(1);
    if (error) serverError("Failed to check contact email");
    if (!data.length) {
        const { error: insertError } = await supabase.from("people_contact_info")
            .insert({ user_id: userId, people_id: input.peopleId, type: "email", value: email });
        if (insertError && insertError.code !== "23505") serverError("Failed to save contact email");
    }
    return linkUnmatchedEvents(supabase, userId, input);
}

export async function createContactForAttendee(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { attendeeEmail: string; name: string }
) {
    const attendeeEmail = emailKey(input.attendeeEmail);
    const name = input.name.trim();
    if (!attendeeEmail || !name) badRequest("An attendee email and name are required");

    // A retry after saving the email must not make a second person.
    const existing = await contactsWithEmail(supabase, userId, attendeeEmail).limit(1);
    if (existing.error) serverError("Failed to check contact email");
    if (existing.data.length) throw new ApiError("This email is already saved. Select an existing contact.", 409);

    const { data: person, error } = await supabase.from("people").insert({ user_id: userId, name }).select().single();
    if (error || !person) serverError("Failed to create contact");
    const { error: insertError } = await supabase.from("people_contact_info")
        .insert({ user_id: userId, people_id: person.id, type: "email", value: attendeeEmail });
    if (insertError) {
        // A transport error can leave the outcome unknown. Only roll back a definite rejection.
        if (insertError.code) await rollbackNewPerson(supabase, userId, person.id);
        serverError("Could not save the attendee email. Check your contacts before retrying.");
    }
    const linkedCount = await linkUnmatchedEvents(supabase, userId, { peopleId: person.id, attendeeEmail });
    return { contact: person, linkedCount };
}
