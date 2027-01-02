import { emailKey as normalizeEmail } from "./attendees";
import { ApiError, badRequest, type ServerSupabaseClient } from "@/server/api/route";
import { refreshGoogleAccessToken, type GoogleOAuthTokenRecord } from "@/server/google-calendar/tokens";

interface GoogleOAuthRecord extends GoogleOAuthTokenRecord {
    google_email: string;
    sync_cursor: string | null;
}

interface CalendarEvent {
    id: string;
    status?: string;
    summary?: string;
    description?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    location?: string;
    organizer?: { email: string; self?: boolean };
    attendees?: Array<{
        email: string;
        displayName?: string;
        responseStatus?: string;
        self?: boolean;
    }>;
}

export { normalizeEmail };

function requiredAccountId(value: unknown) {
    const accountId = typeof value === "string" ? Number(value) : value;
    if (typeof accountId !== "number" || !Number.isSafeInteger(accountId) || accountId <= 0) {
        badRequest("Account ID required");
    }

    return accountId;
}

async function loadUserGoogleOAuthRecord(
    supabase: ServerSupabaseClient,
    userId: string,
    accountId: number
) {
    const { data: oauthRecord, error } = await supabase
        .from("user_google_oauth")
        .select("*")
        .eq("id", accountId)
        .eq("user_id", userId)
        .single();

    if (error || !oauthRecord) {
        throw new ApiError("Account not found", 404);
    }

    return oauthRecord as GoogleOAuthRecord;
}

async function listCalendarEvents(
    supabase: ServerSupabaseClient,
    oauthRecord: GoogleOAuthRecord,
    accessToken: string
) {
    const timeMin = new Date();
    timeMin.setDate(timeMin.getDate() - 90);
    const timeMax = new Date();
    timeMax.setDate(timeMax.getDate() + 30);

    const calendarParams = new URLSearchParams({
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "2500",
    });

    if (oauthRecord.sync_cursor) {
        calendarParams.set("syncToken", oauthRecord.sync_cursor);
        calendarParams.delete("timeMin");
        calendarParams.delete("timeMax");
        calendarParams.delete("orderBy");
    }

    let events: CalendarEvent[] = [];
    let nextPageToken: string | undefined;
    let newSyncToken: string | undefined;

    do {
        if (nextPageToken) calendarParams.set("pageToken", nextPageToken);
        const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?${calendarParams}`;

        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!response.ok) {
            if (response.status === 410 && oauthRecord.sync_cursor) {
                await supabase
                    .from("user_google_oauth")
                    .update({ sync_cursor: null })
                    .eq("id", oauthRecord.id)
                    .eq("user_id", oauthRecord.user_id)
                    .eq("sync_cursor", oauthRecord.sync_cursor)
                    .throwOnError();

                throw new ApiError("Sync token expired, please try again", 409, {
                    error: "Sync token expired, please try again",
                    retry: true,
                });
            }

            throw new Error(`Calendar API error: ${response.status}`);
        }

        const data = await response.json();
        events = events.concat(data.items || []);
        nextPageToken = data.nextPageToken;
        newSyncToken = data.nextSyncToken;
    } while (nextPageToken);

    return { events, newSyncToken };
}

export async function syncGoogleCalendarAccount(
    supabase: ServerSupabaseClient,
    userId: string,
    input: Record<string, unknown>
) {
    const accountId = requiredAccountId(input.accountId);
    const oauthRecord = await loadUserGoogleOAuthRecord(supabase, userId, accountId);

    try {
        const accessToken = await refreshGoogleAccessToken(supabase, oauthRecord);

        const { data: userProfile } = await supabase
            .from("user_profiles")
            .select("linked_emails")
            .eq("id", userId)
            .maybeSingle()
            .throwOnError();

        const linkedEmails = new Set(
            ((userProfile?.linked_emails || []) as string[]).map((email) => normalizeEmail(email))
        );

        const { data: contacts } = await supabase
            .from("people")
            .select(`
                id,
                people_contact_info (type, value)
            `)
            .eq("user_id", userId)
            .eq("people_contact_info.user_id", userId)
            .throwOnError();

        const emailToContact = new Map<string, number>();
        for (const contact of contacts || []) {
            const contactInfo = (contact as { people_contact_info?: Array<{ type: string; value: string }> }).people_contact_info || [];
            for (const info of contactInfo) {
                if (info.type === "email") {
                    emailToContact.set(normalizeEmail(info.value), contact.id);
                }
            }
        }

        const { events, newSyncToken } = await listCalendarEvents(supabase, oauthRecord, accessToken);

        let syncedCount = 0;
        let linkedCount = 0;
        const userEmail = normalizeEmail(oauthRecord.google_email);

        for (const event of events) {
            if (event.status === "cancelled") {
                await supabase.from("people_calendar_events")
                    .delete()
                    .eq("user_id", userId)
                    .eq("google_oauth_id", oauthRecord.id)
                    .eq("calendar_id", "primary")
                    .eq("event_id", event.id)
                    .throwOnError();
                continue;
            }
            const eventStart = event.start?.dateTime || event.start?.date;
            if (!eventStart) continue;

            const attendees = (event.attendees || []).filter(
                (attendee) =>
                    !attendee.self && attendee.email?.trim() &&
                    normalizeEmail(attendee.email) !== userEmail &&
                    !linkedEmails.has(normalizeEmail(attendee.email))
            );

            if (attendees.length === 0) continue;

            const isOrganizer = event.organizer?.self || false;
            const eventEnd = event.end?.dateTime || event.end?.date;

            for (const attendee of attendees) {
                const attendeeEmail = normalizeEmail(attendee.email);
                const contactId = emailToContact.get(attendeeEmail) || null;

                await supabase
                    .from("people_calendar_events")
                    .upsert({
                        user_id: userId,
                        people_id: contactId,
                        google_oauth_id: oauthRecord.id,
                        calendar_id: "primary",
                        event_id: event.id,
                        attendee_email: attendee.email,
                        attendee_name: attendee.displayName || null,
                        event_title: event.summary || null,
                        event_description: event.description || null,
                        event_start: eventStart,
                        event_end: eventEnd || null,
                        event_location: event.location || null,
                        is_organizer: isOrganizer,
                        response_status: attendee.responseStatus || null,
                        updated_at: new Date().toISOString(),
                    }, {
                        onConflict: "user_id,google_oauth_id,calendar_id,event_id,attendee_email",
                    }).throwOnError();

                syncedCount++;
                if (contactId) {
                    linkedCount++;
                    if (new Date(eventStart) <= new Date()) {
                        await supabase
                            .from("people")
                            .update({ last_touchpoint: eventStart })
                            .eq("id", contactId)
                            .eq("user_id", userId)
                            .or(`last_touchpoint.is.null,last_touchpoint.lt.${eventStart}`)
                            .throwOnError();
                    }
                }
            }
        }

        // A failed write leaves the page replayable. Never replace a newer concurrent cursor.
        const now = new Date().toISOString();
        const cursor = supabase.from("user_google_oauth")
            .update({ sync_cursor: newSyncToken || null, last_sync_at: now, updated_at: now })
            .eq("id", oauthRecord.id)
            .eq("user_id", userId);
        if (oauthRecord.sync_cursor) cursor.eq("sync_cursor", oauthRecord.sync_cursor);
        else cursor.is("sync_cursor", null);
        await cursor.throwOnError();

        return {
            success: true,
            eventsProcessed: events.length,
            eventsSynced: syncedCount,
            eventsLinked: linkedCount,
        };
    } catch (err) {
        if (err instanceof ApiError) {
            throw err;
        }

        throw new ApiError("Sync failed", 500);
    }
}
