import { nullableText, requiredRolodexId } from "@/server/rolodex/validation";
import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import {
    readJsonObject,
    requiredString,
    withUser,
    type ServerSupabaseClient,
} from "@/server/api/route";
import { createNote, deleteNote, updateNote, updateNoteEmbedding } from "@/server/rolodex/notes";

function scheduleNoteEmbedding(
    supabase: ServerSupabaseClient,
    userId: string,
    note: { id: number; note: string }
) {
    waitUntil(
        updateNoteEmbedding(supabase, userId, note.id, note.note).catch(() => {
            console.error("Error scheduling note embedding");
        })
    );
}

// POST - Add a note to a person
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const peopleId = requiredRolodexId(body.people_id, "people_id");
    const noteText = requiredString(body.note, "note");
    const calendarEventId = body.calendar_event_id === undefined || body.calendar_event_id === null
        ? undefined
        : requiredRolodexId(body.calendar_event_id, "calendar_event_id");

    const note = await createNote(supabase, user.id, { peopleId, note: noteText, calendarEventId });
    scheduleNoteEmbedding(supabase, user.id, note);
    return NextResponse.json({ note });
});

// PATCH - Update an existing note
export const PATCH = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const noteId = requiredRolodexId(body.note_id, "note_id");
    const noteText = nullableText(body.note, "note") ?? undefined;
    const createdAt = nullableText(body.created_at, "created_at") ?? undefined;

    const note = await updateNote(supabase, user.id, { noteId, note: noteText, createdAt });
    if (noteText?.trim()) {
        scheduleNoteEmbedding(supabase, user.id, note);
    }
    return NextResponse.json({ note });
});

// DELETE - Remove a note
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const noteId = requiredRolodexId(searchParams.get("id"), "Note ID");

    await deleteNote(supabase, user.id, noteId);
    return NextResponse.json({ success: true });
});
