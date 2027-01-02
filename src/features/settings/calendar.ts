import { normalizeEmail } from "./emails";
import type { MatchSuggestion, UnmatchedAttendee } from "./types";

/** The guest request can finish before newly connected email addresses are saved. */
export function unmatchedGuests(attendees: UnmatchedAttendee[], ownEmails: string[]) {
    const own = new Set(ownEmails.map(normalizeEmail));
    return attendees.filter(guest => !own.has(normalizeEmail(guest.attendee_email)));
}

/** Only offer one action per visible guest, using the address from the calendar. */
export function reviewableSuggestions(guests: UnmatchedAttendee[], suggestions: MatchSuggestion[]) {
    const remaining = new Map(guests.map(guest => [normalizeEmail(guest.attendee_email), guest]));
    const result: MatchSuggestion[] = [];
    for (const suggestion of suggestions) {
        if (typeof suggestion?.attendee_email !== "string") continue;
        const { action, matched_contact_id: id, suggested_name: name } = suggestion;
        const email = normalizeEmail(suggestion.attendee_email);
        const guest = remaining.get(email);
        if (!guest) continue;
        if (!["match", "create", "skip", "me"].includes(action)) continue;
        if (action === "match" && (!id || !Number.isSafeInteger(id) || id < 1)) continue;
        if (action === "create" && (typeof name !== "string" || !name.trim())) continue;
        if (suggestion.matched_contact_name != null && typeof suggestion.matched_contact_name !== "string") continue;
        if (typeof suggestion.reason !== "string" || !["high", "medium", "low"].includes(suggestion.confidence)) continue;
        result.push({ ...suggestion, ...guest });
        remaining.delete(email);
    }
    return result;
}
