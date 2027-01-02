import { serverError, type ServerSupabaseClient } from "@/server/api/route";

interface CalendarEvent {
    attendee_email: string;
    attendee_name: string | null;
    event_title: string | null;
    event_start: string;
}

export interface Attendee {
    attendee_email: string;
    attendee_name: string | null;
    event_count: number;
    latest_event: string;
    titles: string[];
}

export function emailKey(email: string) {
    return email.trim().toLowerCase();
}

// Email addresses can contain wildcard characters. PostgREST treats * as
// another spelling of %, so use a literal, case-insensitive regex instead.
export function exactEmail(email: string) {
    return "^" + emailKey(email).replace(/[.*+?^$()|{}[\]\\]/g, "\\$&") + "$";
}

export function groupAttendees(events: CalendarEvent[], linkedEmails: string[]) {
    const excluded = new Set(linkedEmails.map(emailKey));
    const grouped = new Map<string, Attendee>();
    // Events arrive newest first. Retain only the five most recent distinct titles.
    for (const event of events) {
        const key = emailKey(event.attendee_email);
        if (!key || excluded.has(key)) continue;
        const attendee: Attendee = grouped.get(key) ?? {
            attendee_email: event.attendee_email.trim(),
            attendee_name: null,
            event_count: 0,
            latest_event: event.event_start,
            titles: [],
        };
        attendee.event_count++;
        attendee.attendee_name ||= event.attendee_name;
        if (event.event_title && attendee.titles.length < 5 && !attendee.titles.includes(event.event_title)) {
            attendee.titles.push(event.event_title);
        }
        grouped.set(key, attendee);
    }
    return [...grouped.values()].sort((a, b) => b.event_count - a.event_count);
}

export async function loadAttendees(supabase: ServerSupabaseClient, userId: string) {
    const [profile, events] = await Promise.all([
        supabase.from("user_profiles").select("linked_emails, display_name").eq("id", userId).maybeSingle(),
        supabase.from("people_calendar_events")
            .select("attendee_email, attendee_name, event_title, event_start")
            .eq("user_id", userId)
            .is("people_id", null)
            .order("event_start", { ascending: false }),
    ]);
    if (profile.error || events.error) serverError("Failed to fetch unmatched attendees");
    const linkedEmails: string[] = profile.data?.linked_emails ?? [];
    const attendees = groupAttendees(events.data, linkedEmails);
    return { attendees, linkedEmails, displayName: profile.data?.display_name as string | null };
}

export async function listUnmatchedAttendees(supabase: ServerSupabaseClient, userId: string) {
    const { attendees } = await loadAttendees(supabase, userId);
    return attendees.map(({ attendee_email, attendee_name, event_count, latest_event }) => ({
        attendee_email, attendee_name, event_count, latest_event,
    }));
}
