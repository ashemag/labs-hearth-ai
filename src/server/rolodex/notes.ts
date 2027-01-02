import { getOwnedContact } from "./contacts/read";
import { optionalNoteEmbedding, generateEmbedding, generateEmbeddings, formatEmbeddingForSupabase } from "@/lib/embeddings";
import { badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";

function extractMentionIds(noteText: string): number[] {
    const mentionRegex = /@\[([^\]]+)\]\((\d+)\)/g;
    const ids: number[] = [];
    let match;

    while ((match = mentionRegex.exec(noteText)) !== null) {
        const id = parseInt(match[2], 10);
        if (!Number.isNaN(id) && !ids.includes(id)) {
            ids.push(id);
        }
    }

    return ids;
}

async function saveMentions(
    supabase: ServerSupabaseClient,
    userId: string,
    noteId: number,
    mentionedPeopleIds: number[]
) {
    if (mentionedPeopleIds.length === 0) return;

    const { data: owned, error: lookupError } = await supabase
        .from("people")
        .select("id")
        .eq("user_id", userId)
        .in("id", mentionedPeopleIds);
    if (lookupError) {
        console.error("Could not verify note mentions");
        return;
    }
    if (!owned?.length) return;
    const mentionRecords = owned.map(({ id }) => ({
        user_id: userId,
        note_id: noteId,
        mentioned_people_id: id,
    }));

    const { error } = await supabase
        .from("people_note_mentions")
        .insert(mentionRecords);

    if (error) console.error("Failed to record note mentions");
}

export async function createNote(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { peopleId: number; note: string; calendarEventId?: number }
) {
    await getOwnedContact(supabase, userId, input.peopleId);
    if (input.calendarEventId) {
        const { data: calendarEvent, error: calendarEventError } = await supabase
            .from("people_calendar_events")
            .select("id")
            .eq("id", input.calendarEventId)
            .eq("user_id", userId)
            .eq("people_id", input.peopleId)
            .single();

        if (calendarEventError || !calendarEvent) {
            badRequest("Calendar event not found for this contact");
        }
    }

    const { data, error } = await supabase
        .from("people_notes")
        .insert({
            user_id: userId,
            people_id: input.peopleId,
            note: input.note,
            calendar_event_id: input.calendarEventId || null,
            source_type: "rolodex",
        })
        .select()
        .single();

    if (error) {
        serverError("Failed to save note");
    }

    await saveMentions(supabase, userId, data.id, extractMentionIds(input.note));

    return data;
}

export async function updateNoteEmbedding(
    supabase: ServerSupabaseClient,
    userId: string,
    noteId: number,
    note: string
) {
    const embedding = await optionalNoteEmbedding(note);

    if (!embedding) {
        return;
    }

    const { error } = await supabase
        .from("people_notes")
        .update({ embedding })
        .eq("id", noteId)
        .eq("user_id", userId)
        .eq("note", note);

    if (error) console.error("Failed to update note embedding");
}

export async function updateNote(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { noteId: number; note?: string; createdAt?: string }
) {
    const updateData: { note?: string; created_at?: string; embedding?: string | null } = {};

    if (input.note?.trim()) {
        updateData.note = input.note.trim();
        updateData.embedding = null;
    }

    if (input.createdAt) {
        updateData.created_at = input.createdAt;
    }

    if (Object.keys(updateData).length === 0) {
        badRequest("No fields to update");
    }

    const { data, error } = await supabase
        .from("people_notes")
        .update(updateData)
        .eq("id", input.noteId)
        .eq("user_id", userId)
        .select()
        .single();

    if (error) {
        serverError("Failed to update note");
    }

    if (updateData.note) {
        await supabase
            .from("people_note_mentions")
            .delete()
            .eq("note_id", input.noteId)
            .eq("user_id", userId);

        await saveMentions(supabase, userId, input.noteId, extractMentionIds(updateData.note));
    }

    return data;
}

export async function deleteNote(
    supabase: ServerSupabaseClient,
    userId: string,
    noteId: number
) {
    const { error } = await supabase
        .from("people_notes")
        .delete()
        .eq("id", noteId)
        .eq("user_id", userId);

    if (error) {
        serverError("Failed to delete note");
    }
}

export async function searchNotes(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { query: string; limit: number; threshold: number }
) {
    const queryEmbedding = await generateEmbedding(input.query);
    const { data: results, error } = await supabase.rpc("search_notes_by_embedding", {
        search_embedding: formatEmbeddingForSupabase(queryEmbedding),
        search_user_id: userId,
        match_threshold: input.threshold,
        match_count: input.limit,
    });

    if (error) {
        serverError("Failed to search notes");
    }

    if (!results || results.length === 0) {
        return [];
    }

    const peopleIds = [...new Set(results.map((result: { people_id: number }) => result.people_id))];
    const { data: people, error: peopleError } = await supabase
        .from("people")
        .select("id, name, custom_profile_image_url")
        .eq("user_id", userId)
        .in("id", peopleIds);

    if (peopleError) serverError("Failed to load contacts for note search");
    const peopleMap = new Map(people?.map((person) => [person.id, person]) || []);

    return results.map((result: {
        id: number;
        people_id: number;
        note: string;
        source_type: string;
        created_at: string;
        similarity: number;
    }) => ({
        ...result,
        person: peopleMap.get(result.people_id) || null,
    }));
}

export async function backfillNoteEmbeddings(
    supabase: ServerSupabaseClient,
    userId: string,
    batchSize: number
) {
    const { data: notes, error: fetchError } = await supabase
        .from("people_notes")
        .select("id, note")
        .eq("user_id", userId)
        .is("embedding", null)
        .order("created_at", { ascending: true })
        .limit(batchSize);

    if (fetchError) {
        serverError("Failed to fetch notes");
    }

    if (!notes || notes.length === 0) {
        return {
            message: "All notes already have embeddings",
            processed: 0,
            remaining: 0,
        };
    }

    // Preserve positional correspondence if a legacy note has no text.
    const valid = notes.filter((note) => note.note?.trim());
    const embeddings = await generateEmbeddings(valid.map((note) => note.note));
    let successCount = 0;
    let errorCount = notes.length - valid.length;

    for (let i = 0; i < valid.length; i++) {
        const note = valid[i];
        const embedding = embeddings[i];

        if (!embedding) {
            errorCount++;
            continue;
        }

        const { error } = await supabase
            .from("people_notes")
            .update({ embedding: formatEmbeddingForSupabase(embedding) })
            .eq("id", note.id)
            .eq("user_id", userId)
            .eq("note", note.note);

        if (error) {
            errorCount++;
        } else {
            successCount++;
        }
    }

    const { count: remainingCount } = await supabase
        .from("people_notes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("embedding", null);


    return {
        message: `Processed ${successCount} notes`,
        processed: successCount,
        errors: errorCount,
        remaining: remainingCount || 0,
    };
}

export async function getNoteEmbeddingStatus(supabase: ServerSupabaseClient, userId: string) {
    const { count: totalCount } = await supabase
        .from("people_notes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);

    const { count: withEmbeddingCount } = await supabase
        .from("people_notes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .not("embedding", "is", null);

    const total = totalCount || 0;
    const withEmbedding = withEmbeddingCount || 0;
    const withoutEmbedding = total - withEmbedding;

    return {
        total,
        with_embedding: withEmbedding,
        without_embedding: withoutEmbedding,
        percentage_complete: total > 0 ? Math.round((withEmbedding / total) * 100) : 100,
    };
}
