import { useEffect, useRef, useState } from "react";
import { AtSign, Calendar, X } from "lucide-react";
import { requestJson } from "@/lib/request";
import type { CalendarEvent, Contact, Note } from "../types";
import { readDraft, serializeDraft } from "./mentions";
import type { UpdateProfile } from "./model";
import NoteEditor from "./NoteEditor";
import { commitNote, formatCalendarEventDate } from "./timeline";
import { useProfileAction } from "./useProfileAction";

interface NoteComposerProps {
    contactId: number;
    contacts: Contact[];
    update: UpdateProfile;
    attached: CalendarEvent | null;
    detach: () => void;
}

export default function NoteComposer({ contactId, contacts, update, attached, detach }: NoteComposerProps) {
    const [draft, setDraft] = useState(() => readDraft());
    const input = useRef<HTMLTextAreaElement>(null);
    const { pending, run } = useProfileAction();

    useEffect(() => {
        const previous = document.activeElement;
        const timer = window.setTimeout(() => {
            if (document.activeElement === previous && input.current?.offsetHeight) {
                input.current.focus({ preventScroll: true });
            }
        }, 350);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (attached) input.current?.focus();
    }, [attached]);

    function reset() {
        setDraft(readDraft());
        detach();
    }

    function save(event: React.FormEvent) {
        event.preventDefault();
        if (!draft.text.trim()) return;
        void run(async () => {
            const temporary: Note = {
                id: -Date.now(), note: serializeDraft(draft), source_type: "rolodex",
                created_at: new Date().toISOString(), calendar_event_id: attached?.id ?? null,
            };
            update((current) => ({ notes: [temporary, ...current.notes] }));
            try {
                const { note } = await requestJson<{ note: Note }>("/api/rolodex/notes", "POST", {
                    people_id: contactId, note: temporary.note, calendar_event_id: attached?.id,
                });
                update((current) => ({ notes: commitNote(current.notes, temporary.id, note) }));
                reset();
            } catch (error) {
                update((current) => ({ notes: current.notes.filter((note) => note.id !== temporary.id) }));
                throw error;
            }
        });
    }

    return (
        <form
            onSubmit={save}
            className="relative mb-5 overflow-hidden rounded-xl border border-gray-100 bg-gray-50 transition-all duration-200 hover:border-gray-200 focus-within:border-gray-300 focus-within:bg-white focus-within:shadow-sm dark:border-gray-800 dark:bg-gray-800/30 dark:focus-within:border-gray-600 dark:focus-within:bg-gray-800"
        >
            <NoteEditor contacts={contacts} draft={draft} onChange={setDraft} input={input} disabled={pending} />
            {attached && (
                <div className="mx-4 mb-3 inline-flex max-w-[calc(100%-2rem)] items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    <Calendar className="h-3 w-3 shrink-0" />
                    <span className="truncate">Attached to {attached.event_title || "Calendar event"} · {formatCalendarEventDate(attached.event_start)}</span>
                    <button type="button" onClick={detach} disabled={pending} aria-label="Remove calendar event attachment" className="ml-0.5 rounded-full p-0.5 text-emerald-500 hover:bg-emerald-100">
                        <X className="h-3 w-3" />
                    </button>
                </div>
            )}
            {draft.text.trim() && (
                <div className="flex items-center justify-between border-t border-gray-100 p-4 dark:border-gray-700/70">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400 dark:text-gray-500">
                        <AtSign className="h-3.5 w-3.5" /> mention
                    </span>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={reset} disabled={pending} className="h-9 rounded-lg px-3 text-sm font-medium text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-300">
                            Cancel
                        </button>
                        <button type="submit" disabled={pending} className="h-9 min-w-[82px] whitespace-nowrap rounded-lg bg-gray-900 px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40 dark:bg-white dark:text-gray-900">
                            {pending ? "Saving..." : "Save"}
                        </button>
                    </div>
                </div>
            )}
        </form>
    );
}
