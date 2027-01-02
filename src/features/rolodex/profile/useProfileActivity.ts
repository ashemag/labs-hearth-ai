import { useEffect, useState } from "react";
import { toast } from "sonner";
import { requestJson, errorMessage } from "@/lib/request";
import type { Note } from "../types";
import type { UpdateProfile } from "./model";
import { mergeSummary, type Message } from "./timeline";

interface SummaryResponse {
    generated?: boolean;
    note?: Omit<Note, "calendar_event_id">;
}

export function useProfileActivity(id: number, update: UpdateProfile, open: boolean) {
    const [generating, setGenerating] = useState(true);
    const [showMessages, setShowMessages] = useState(false);
    const [messages, setMessages] = useState<Message[] | null>(null);

    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        const { signal } = controller;
        // Wait for the panel to open before requesting an optional, potentially billable summary.
        const timer = window.setTimeout(() => {
            requestJson<SummaryResponse>(`/api/rolodex/contacts/${id}/generate-summary`, "POST", undefined, signal)
                .then(({ generated, note }) => {
                    if (!signal.aborted && generated && note) {
                        update((contact) => ({ notes: mergeSummary(contact.notes, { ...note, calendar_event_id: null }) }));
                    }
                })
                .catch(() => {
                    // Summary generation is optional. Never block viewing existing notes on failure.
                })
                .finally(() => { if (!signal.aborted) setGenerating(false); });
        }, 350);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [id, open, update]);

    useEffect(() => {
        if (!open || !showMessages || messages) return;
        const controller = new AbortController();
        const { signal } = controller;
        requestJson<{ messages: Message[] }>(`/api/rolodex/imessages?people_id=${id}&limit=100`, "GET", undefined, signal)
            .then((data) => { if (!signal.aborted) setMessages(data.messages); })
            .catch((error) => {
                if (signal.aborted) return;
                setShowMessages(false);
                toast.error(errorMessage(error));
            });
        return () => controller.abort();
    }, [id, messages, open, showMessages]);

    return {
        generating,
        messages: showMessages ? messages : null,
        showMessages,
        toggleMessages: () => setShowMessages((visible) => !visible),
    };
}
