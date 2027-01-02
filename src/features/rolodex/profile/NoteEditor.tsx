import Image from "next/image";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { getProfileImage, type Contact } from "../types";
import { editDraft, insertMention, mentionAt, type NoteDraft } from "./mentions";

interface NoteEditorProps {
    contacts: Contact[];
    draft: NoteDraft;
    onChange: (next: NoteDraft) => void;
    input: React.RefObject<HTMLTextAreaElement>;
    disabled: boolean;
    editing?: boolean;
}

/** Both new notes and inline edits use the same mention picker and text representation. */
export default function NoteEditor({ contacts, draft, onChange, input, disabled, editing }: NoteEditorProps) {
    const [cursor, setCursor] = useState<number | null>(null);
    const [index, setIndex] = useState(0);
    const restoreCursor = useRef<number | null>(null);
    const listId = useId();
    const match = cursor === null ? null : mentionAt(draft.text, cursor);
    const suggestions = match ? contacts.filter((person) => person.name.toLowerCase().includes(match.query)).slice(0, 5) : [];
    const active = Math.min(index, suggestions.length - 1);

    useLayoutEffect(() => {
        const field = input.current;
        if (!field) return;
        field.style.height = "auto";
        field.style.height = Math.min(field.scrollHeight, 160) + "px";
        if (restoreCursor.current !== null) {
            field.focus();
            field.setSelectionRange(restoreCursor.current, restoreCursor.current);
            restoreCursor.current = null;
        }
    }, [input, draft.text]);

    function choose(person: Contact) {
        if (!match) return;
        const next = insertMention(draft, match, person);
        restoreCursor.current = next.cursor;
        setCursor(null);
        onChange(next.draft);
    }

    function keyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
        if (event.nativeEvent.isComposing) return;
        if (suggestions.length && ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Escape") setCursor(null);
            else if (event.key === "ArrowDown") setIndex(Math.min(active + 1, suggestions.length - 1));
            else if (event.key === "ArrowUp") setIndex(Math.max(active - 1, 0));
            else choose(suggestions[active]);
        } else if (editing && event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        }
    }

    return (
        <Popover open={suggestions.length > 0} onOpenChange={(open) => { if (!open) setCursor(null); }}>
            <PopoverAnchor asChild>
                <textarea
                    ref={input} rows={1} autoFocus={editing} disabled={disabled}
                    aria-label={editing ? "Edit note" : "Write a note"} placeholder="Write a note..."
                    aria-autocomplete="list" aria-controls={suggestions.length ? listId : undefined}
                    aria-activedescendant={suggestions.length ? `${listId}-${active}` : undefined}
                    value={draft.text}
                    onChange={(event) => {
                        const { value, selectionStart } = event.currentTarget;
                        onChange(editDraft(draft, value, selectionStart));
                        setCursor(selectionStart);
                        setIndex(0);
                    }}
                    onKeyDown={keyDown}
                    onSelect={(event) => {
                        if (event.currentTarget.selectionStart !== cursor) setCursor(null);
                    }}
                    onBlur={() => setCursor(null)}
                    className={editing
                        ? "min-w-0 flex-1 resize-none rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        : "block w-full resize-none bg-transparent p-4 text-[15px] leading-6 text-gray-900 placeholder:text-gray-400 focus:outline-none dark:text-white"}
                    style={{ minHeight: editing ? "34px" : draft.text.trim() ? "96px" : "56px" }}
                />
            </PopoverAnchor>
            <PopoverContent
                role="listbox" id={listId} aria-label="Mention a contact" align="start" collisionPadding={12}
                onOpenAutoFocus={(event) => event.preventDefault()}
                onCloseAutoFocus={(event) => event.preventDefault()}
                onMouseDown={(event) => { event.stopPropagation(); event.preventDefault(); }}
                onEscapeKeyDown={(event) => event.stopPropagation()}
                className="z-[9999] max-h-[min(12rem,var(--radix-popover-content-available-height))] w-[min(16rem,calc(100vw-24px))] overflow-y-auto rounded-xl px-0 py-1 shadow-lg"
            >
                {suggestions.map((person, i) => {
                    const image = getProfileImage(person);
                    return (
                        <button
                            key={person.id} id={`${listId}-${i}`} type="button" role="option" aria-selected={i === active}
                            onClick={() => choose(person)}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-gray-50 aria-selected:bg-gray-100 dark:hover:bg-gray-800 dark:aria-selected:bg-gray-700"
                        >
                            {image ? <Image src={image} alt="" width={22} height={22} unoptimized className="rounded-full" /> : (
                                <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-gray-100 text-[10px] font-medium text-gray-500 dark:bg-gray-700">
                                    {person.name.charAt(0).toUpperCase()}
                                </span>
                            )}
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{person.name}</span>
                                {person.x_profile && <span className="block text-[11px] text-gray-400">@{person.x_profile.username}</span>}
                            </span>
                        </button>
                    );
                })}
            </PopoverContent>
        </Popover>
    );
}
