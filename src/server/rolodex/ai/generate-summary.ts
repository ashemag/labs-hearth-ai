import { NextResponse } from "next/server";
import { decrypt } from "@/lib/crypto";
import { optionalNoteEmbedding } from "@/lib/embeddings";
import { withUser, type ServerSupabaseClient } from "@/server/api/route";
import { getOwnedContact } from "../contacts/read";
import { requiredRolodexId } from "../validation";
import { generateConversationSummary } from "./summary-provider";

export const POST = withUser<{ id: string }>(async (req, { supabase, user }, { params }) => {
    const peopleId = requiredRolodexId(params.id, "contact ID");
    return NextResponse.json(await refreshContactSummary(supabase, user.id, peopleId, req.signal));
});

function skipped(reason: string) {
    return { skipped: true, reason };
}

export async function refreshContactSummary(
    supabase: ServerSupabaseClient, userId: string, peopleId: number, signal?: AbortSignal
) {
    const contact = await getOwnedContact(supabase, userId, peopleId);
    const owner = { user_id: userId, people_id: peopleId };
    const summaries = { ...owner, source_type: "auto_summary" };
    const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString();

    const { data: settings, error: settingsError } = await supabase
        .from("user_ai_settings")
        .select("provider, api_key_encrypted")
        .eq("user_id", userId)
        .maybeSingle();
    if (settingsError) return skipped("generation_failed");
    if (!settings?.api_key_encrypted) return skipped("no_ai_configured");

    const { data: recent, error: recentError } = await supabase
        .from("people_notes")
        .select("id")
        .match(summaries)
        .gte("created_at", oneDayAgo)
        .limit(1);
    if (recentError) return skipped("generation_failed");
    if (recent.length) return skipped("recent_summary_exists");

    const { data: messages, error: messagesError } = await supabase
        .from("people_imessages")
        .select("message_text, is_from_me")
        .match(owner)
        .gte("message_date", oneDayAgo)
        .not("message_text", "is", null)
        .order("message_date", { ascending: false })
        .limit(100);
    if (messagesError) return skipped("generation_failed");
    if (messages.length < 3) return skipped("insufficient_messages");
    if (messages.reduce((sum, m) => sum + m.message_text.length, 0) < 50) return skipped("messages_too_short");

    try {
        signal?.throwIfAborted();
        const note = await generateConversationSummary(
            decrypt(settings.api_key_encrypted), settings.provider, contact.name, messages, signal
        );
        if (!note || note === "SKIP") return skipped("content_not_summarizable");
        const embedding = await optionalNoteEmbedding(note);
        signal?.throwIfAborted();

        const { data: saved, error } = await supabase.from("people_notes")
            .insert({ ...summaries, note, embedding, created_at: new Date().toISOString() })
            .select("id, note, source_type, created_at")
            .single();
        if (error || !saved) return skipped("generation_failed");

        // Only prune after a successful write. An overlapping request may already have saved a newer row.
        const { error: cleanupError } = await supabase.from("people_notes")
            .delete().match(summaries).lt("id", saved.id);
        if (cleanupError) console.warn("Could not remove older contact summaries");
        return { generated: true, note: saved };
    } catch {
        // Provider errors may contain credentials or private message excerpts.
        return skipped("generation_failed");
    }
}
