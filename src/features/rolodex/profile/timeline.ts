import type { CalendarEvent, Compliment, Contact, Note, Touchpoint } from "../types";

export interface Message {
    id: number;
    message_text: string;
    is_from_me: boolean;
    message_date: string;
}

export type TimelineItem =
    | { type: "note"; data: Note }
    | { type: "touchpoint"; data: Touchpoint }
    | { type: "calendar"; data: CalendarEvent }
    | { type: "message"; data: Message }
    | { type: "compliment"; data: Compliment };

function parseCalendarDate(value: string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        return new Date(year, month - 1, day);
    }
    return new Date(value);
}

export function formatCalendarEventDate(start: string, today = new Date()) {
    const date = parseCalendarDate(start);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    const midnight = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    const days = Math.round((midnight(date) - midnight(today)) / 86_400_000);
    const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday"
        : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return day;
    return `${day} at ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

export function changeNoteDay(createdAt: string, day: Date) {
    const date = new Date(createdAt);
    date.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
    return date.toISOString();
}

export function buildTimeline(
    contact: Pick<Contact, "notes" | "touchpoints" | "calendar_events" | "compliments">,
    messages: Message[]
) {
    const items: Array<TimelineItem & { timestamp: number }> = [];
    for (const note of contact.notes) {
        if (!note.note.includes("LinkedIn Profile Import")) {
            items.push({ type: "note", data: note, timestamp: Date.parse(note.created_at) });
        }
    }
    for (const data of contact.touchpoints) items.push({ type: "touchpoint", data, timestamp: Date.parse(data.created_at) });
    for (const data of contact.calendar_events) items.push({ type: "calendar", data, timestamp: parseCalendarDate(data.event_start).getTime() });
    for (const data of contact.compliments) items.push({ type: "compliment", data, timestamp: Date.parse(data.created_at) });
    for (const data of messages) items.push({ type: "message", data, timestamp: Date.parse(data.message_date) });
    return items.sort((a, b) => b.timestamp - a.timestamp);
}

/** Realtime can deliver the saved row before the POST returns or replace a pending row. */
export function commitNote(notes: Note[], temporaryId: number, saved: Note) {
    const remaining = notes.filter((note) => note.id !== temporaryId);
    return remaining.some((note) => note.id === saved.id) ? remaining : [saved, ...remaining];
}

export function mergeSummary(notes: Note[], summary: Note) {
    if (notes.some((note) => note.id === summary.id ||
        (note.source_type === "auto_summary" && Date.parse(note.created_at) > Date.parse(summary.created_at)))) {
        return notes;
    }
    return [summary, ...notes.filter((note) => note.source_type !== "auto_summary")];
}

export function patchNote(notes: Note[], original: Note, saved: Note, field: "note" | "created_at") {
    const updated = notes.map((note) => note.id === original.id && note[field] === original[field]
        ? { ...note, [field]: saved[field] }
        : note);
    return field === "created_at" ? updated.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)) : updated;
}
