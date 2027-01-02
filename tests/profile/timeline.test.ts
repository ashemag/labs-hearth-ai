import assert from "node:assert/strict";
import test from "node:test";
import { buildTimeline, changeNoteDay, commitNote, formatCalendarEventDate, mergeSummary, patchNote } from "@/features/rolodex/profile/timeline";
import type { Note } from "@/features/rolodex/types";

const note: Note = { id: 1, note: "Hello", source_type: "rolodex", created_at: "2026-01-01T12:00:00Z", calendar_event_id: 5 };
const summary: Note = { ...note, id: 2, note: "Summary", source_type: "auto_summary", calendar_event_id: null };

test("all-day events stay on their local calendar day and date edits preserve the time", () => {
    const today = new Date(2026, 0, 1, 21, 45, 18, 333);
    assert.equal(formatCalendarEventDate("2026-01-01", today), "Today");
    assert.equal(formatCalendarEventDate("2026-01-02", today), "Tomorrow");
    assert.equal(formatCalendarEventDate("2025-12-31", today), "Yesterday");
    assert.equal(formatCalendarEventDate("invalid", today), "Date unavailable");
    const selected = new Date(2025, 6, 3);
    assert.equal(changeNoteDay(today.toISOString(), selected), new Date(2025, 6, 3, 21, 45, 18, 333).toISOString());
    assert.equal(selected.getHours(), 0);
});

test("timeline interleaves messages and calendar events without exposing raw LinkedIn imports", () => {
    const rows = buildTimeline({
        notes: [note, { ...note, id: 2, note: "LinkedIn Profile Import" }],
        calendar_events: [{
            id: 5, event_title: "Coffee", event_start: "2026-02-01", event_end: null, event_location: null,
            attendee_email: "person@example.com", attendee_name: null, created_at: note.created_at,
        }],
        touchpoints: [{ id: 10, created_at: "2025-10-10" }],
        compliments: [{ id: 11, compliment: "Nice", context: null, received_at: null, created_at: "2025-12-12" }],
    }, [{ id: 12, is_from_me: true, message_text: "Hello", message_date: "2026-01-03T00:00:00Z" }]);
    assert.deepEqual(rows.map((row) => row.type), ["calendar", "message", "note", "compliment", "touchpoint"]);
});

test("note saves handle an optimistic row, a preempting realtime update, and a replaced list", () => {
    const pending = { ...note, id: -1 };
    const latest = { ...note, note: "Newer" };
    assert.deepEqual(commitNote([pending, summary], -1, note), [note, summary]);
    assert.deepEqual(commitNote([pending, latest], -1, note), [latest]);
    assert.deepEqual(commitNote([], -1, note), [note]);
});

test("delayed patches update only the field they changed and cannot undo later edits", () => {
    const edited = { ...note, note: "Edited" };
    const newer = { ...note, note: "Newer" };
    const redated = { ...note, created_at: "2025-03-05T05:00:00Z" };
    assert.deepEqual(patchNote([newer], note, edited, "note"), [newer]);
    assert.deepEqual(patchNote([edited, summary], note, redated, "created_at"), [summary, { ...redated, note: "Edited" }]);
    assert.deepEqual(patchNote([], note, edited, "note"), []);
});

test("a stale or repeated summary cannot replace a newer one", () => {
    const newer = { ...summary, id: 3, created_at: "2026-03-01T00:00:00Z" };
    const notes = [newer, note];
    assert.deepEqual(mergeSummary([summary, note], newer), notes);
    assert.equal(mergeSummary(notes, summary), notes);
    assert.equal(mergeSummary(notes, newer), notes);
});
