import { useRef, useState } from "react";
import { Calendar, Pencil, Trash2, X } from "lucide-react";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { requestJson } from "@/lib/request";
import { formatTimeAgo, type CalendarEvent, type Contact, type Note } from "../types";
import { cancelOnEscape, EditorActions, overlayEvents } from "./EditorActions";
import { readDraft, serializeDraft, type NoteDraft } from "./mentions";
import type { UpdateProfile } from "./model";
import NoteEditor from "./NoteEditor";
import { changeNoteDay, patchNote } from "./timeline";
import { useProfileAction } from "./useProfileAction";

interface TimelineNoteProps {
    note: Note;
    contacts: Contact[];
    linkedEvent?: CalendarEvent;
    update: UpdateProfile;
    renderNoteWithMentions: (text: string) => React.ReactNode;
}

const endpoint = "/api/rolodex/notes";

export default function TimelineNote({ note, contacts, linkedEvent, update, renderNoteWithMentions }: TimelineNoteProps) {
    const [draft, setDraft] = useState<NoteDraft | null>(null);
    const [dateOpen, setDateOpen] = useState(false);
    const input = useRef<HTMLTextAreaElement>(null);
    const { pending, run } = useProfileAction();
    const cancel = () => setDraft(null);
    const auto = note.source_type === "website_analysis" || note.source_type === "auto_summary";

    function save(field: "note" | "created_at", value: string) {
        void run(async () => {
            const { note: saved } = await requestJson<{ note: Note }>(endpoint, "PATCH", {
                note_id: note.id, [field]: value,
            });
            update((current) => ({ notes: patchNote(current.notes, note, saved, field) }));
            if (field === "note") cancel();
            else setDateOpen(false);
        });
    }

    function remove() {
        void run(async () => {
            await requestJson(`${endpoint}?id=${note.id}`, "DELETE");
            update((current) => ({ notes: current.notes.filter((item) => item.id !== note.id) }));
        });
    }

    if (draft) {
        return (
            <form
                className="relative flex items-center gap-2" onKeyDown={(event) => cancelOnEscape(event, cancel)}
                onSubmit={(event) => {
                    event.preventDefault();
                    if (draft.text.trim()) save("note", serializeDraft(draft));
                }}
            >
                <NoteEditor contacts={contacts} draft={draft} onChange={setDraft} input={input} editing disabled={pending} />
                <EditorActions pending={pending} disabled={!draft.text.trim()} cancel={cancel} />
            </form>
        );
    }

    return (
        <div className="group relative rounded-lg">
            <p className="whitespace-pre-wrap break-words pr-14 text-[13px] leading-relaxed text-gray-700 dark:text-gray-300">
                {renderNoteWithMentions(note.note)}
            </p>
            <div className="mt-1 flex items-center gap-1.5">
                <Popover open={dateOpen} onOpenChange={setDateOpen}>
                    <PopoverTrigger asChild>
                        <button disabled={pending || note.id < 0} title="Click to change date"
                            className="flex shrink-0 items-center gap-1 text-[11px] text-gray-400 transition-colors hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-400">
                            <Calendar className="h-2.5 w-2.5" /> {formatTimeAgo(note.created_at)}
                        </button>
                    </PopoverTrigger>
                    <PopoverContent {...overlayEvents} className="w-auto p-0" align="start" collisionPadding={8}>
                        <div className="flex items-center justify-between px-3 pt-2">
                            <span className="text-xs font-medium text-gray-500">Change date</span>
                            <button onClick={() => setDateOpen(false)} className="rounded p-1 text-gray-400 hover:text-gray-600" aria-label="Close date picker">
                                <X className="h-3 w-3" />
                            </button>
                        </div>
                        <CalendarPicker
                            mode="single" selected={new Date(note.created_at)} defaultMonth={new Date(note.created_at)}
                            onSelect={(date) => { if (date) save("created_at", changeNoteDay(note.created_at, date)); }}
                            disabled={(date: Date) => pending || date > new Date()} initialFocus
                        />
                        <div className="border-t border-gray-200 p-2 text-center text-xs text-gray-500 dark:border-gray-700">
                            {pending ? "Saving..." : "Select a new date"}
                        </div>
                    </PopoverContent>
                </Popover>
                {linkedEvent && (
                    <span className="inline-flex max-w-[180px] items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
                        <Calendar className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{linkedEvent.event_title || "Calendar event"}</span>
                    </span>
                )}
                {auto && (
                    <span className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-500 dark:bg-violet-900/30 dark:text-violet-400">
                        {note.source_type === "auto_summary" ? "ai summary" : "auto"}
                    </span>
                )}
            </div>
            {note.id > 0 && (
                <div className="absolute right-0 top-0 flex items-center gap-0.5 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                    <button
                        onClick={() => setDraft(readDraft(note.note))} disabled={pending} title="Edit note"
                        className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    >
                        <Pencil className="h-3 w-3" />
                    </button>
                    <button onClick={remove} disabled={pending} title="Delete note" className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20">
                        <Trash2 className="h-3 w-3" />
                    </button>
                </div>
            )}
        </div>
    );
}
