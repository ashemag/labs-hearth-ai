import { useMemo, useRef, useState } from "react";
import { AtSign, Loader2, UserPlus, Users } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { getXUsername, parsePeople, type PersonEntry } from "../funnel";
import type { Contact, RolodexList } from "../types";
import { ContactAvatar } from "./ContactGroups";
import type { AddPersonResult } from "../hooks/useContactCreation";

interface AddToFunnelProps {
    list: RolodexList;
    contacts: Contact[];
    onAddContact: (contactId: number) => Promise<AddPersonResult>;
    onAddEntry: (entry: PersonEntry) => Promise<AddPersonResult>;
}

const maxMatches = 6;

function describeEntry({ kind, text }: PersonEntry) {
    const username = kind === "profile" && getXUsername(text);
    return username ? `@${username}` : text.replace(/^https?:\/\/(www\.)?/, "");
}

export default function AddToFunnel({ list, contacts, onAddContact, onAddEntry }: AddToFunnelProps) {
    const [text, setText] = useState("");
    const [open, setOpen] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const [errors, setErrors] = useState<{ label: string; message: React.ReactNode }[]>([]);
    const inputRef = useRef<HTMLInputElement>(null);

    const entries = useMemo(() => parsePeople(text), [text]);
    const single = entries.length === 1 ? entries[0] : null;
    const matches = useMemo(() => {
        if (single?.kind !== "name") return [];
        const query = single.text.toLowerCase();
        return contacts
            .filter((contact) => contact.name.toLowerCase().includes(query))
            .sort((a, b) => Number(b.name.toLowerCase().startsWith(query)) - Number(a.name.toLowerCase().startsWith(query)))
            .slice(0, maxMatches);
    }, [contacts, single]);

    const run = async (people: { label: string; text: string; add: () => Promise<AddPersonResult> }[]) => {
        setOpen(false);
        setErrors([]);
        const failed: typeof errors = [];
        const remaining: string[] = [];

        // One at a time, so a long paste doesn't hit X's rate limit all at once.
        for (let i = 0; i < people.length; i++) {
            setProgress({ done: i, total: people.length });
            const result = await people[i].add();
            if (result.ok) continue;
            failed.push({ label: people[i].label, message: result.error });
            remaining.push(people[i].text);
            if (result.stop) {
                remaining.push(...people.slice(i + 1).map((person) => person.text));
                break;
            }
        }

        // Anyone who wasn't added stays in the field, ready to fix or retry.
        setText(remaining.join(", "));
        setErrors(failed);
        setProgress(null);
        requestAnimationFrame(() => inputRef.current?.focus());
    };

    const addEntries = () => run(entries.map((entry) => ({
        label: describeEntry(entry),
        text: entry.text,
        add: () => onAddEntry(entry),
    })));

    return (
        <div className="pb-5">
            <Command
                shouldFilter={false}
                label={`Add people to ${list.name}`}
                onFocus={() => setOpen(true)}
                onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Escape") setOpen(false);
                    // Enter would otherwise pick a row from a list that isn't showing.
                    if (e.key === "Enter" && !open) {
                        e.preventDefault();
                        setOpen(true);
                    }
                }}
                className="relative overflow-visible rounded-lg border border-input focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 [&_[cmdk-input-wrapper]]:border-0"
            >
                <CommandInput
                    ref={inputRef}
                    value={text}
                    disabled={!!progress}
                    onValueChange={(value) => {
                        setText(value);
                        setOpen(true);
                        setErrors([]);
                    }}
                    onPaste={(e) => {
                        // A one-line field drops line breaks, which would run a pasted column together.
                        const pasted = e.clipboardData.getData("text");
                        if (!/\n/.test(pasted.trim())) return;
                        e.preventDefault();
                        const { selectionStart, selectionEnd } = e.currentTarget;
                        setErrors([]);
                        setText(
                            text.slice(0, selectionStart ?? text.length)
                            + pasted.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(", ")
                            + text.slice(selectionEnd ?? text.length)
                        );
                        setOpen(true);
                    }}
                    placeholder="Paste X profiles or type a name"
                />
                {open && entries.length > 0 && !progress && (
                    <CommandList
                        // Keeps focus in the field, so choosing a row doesn't close the list first.
                        onMouseDown={(e) => e.preventDefault()}
                        className="absolute inset-x-0 top-full z-20 mt-1.5 rounded-lg border border-gray-200 bg-popover shadow-lg shadow-gray-900/5"
                    >
                        <CommandGroup>
                            {matches.map((contact) => {
                                const added = list.member_ids.includes(contact.id);
                                return (
                                    <CommandItem
                                        key={contact.id}
                                        value={`contact-${contact.id}`}
                                        disabled={added}
                                        onSelect={() => run([{
                                            label: contact.name,
                                            text: contact.name,
                                            add: () => onAddContact(contact.id),
                                        }])}
                                    >
                                        <ContactAvatar contact={contact} size="sm" />
                                        <span className="truncate">{contact.name}</span>
                                        {added && <span className="ml-auto shrink-0 text-xs text-gray-500">Already here</span>}
                                    </CommandItem>
                                );
                            })}
                            <CommandItem value="add" onSelect={addEntries}>
                                {!single ? <Users /> : single.kind === "profile" ? <AtSign /> : <UserPlus />}
                                <span className="truncate">
                                    {!single
                                        ? `Add ${entries.length} people: ${entries.map(describeEntry).join(", ")}`
                                        : single.kind === "profile"
                                            ? `Add ${describeEntry(single)}`
                                            : `Create “${single.text}”`}
                                </span>
                            </CommandItem>
                        </CommandGroup>
                    </CommandList>
                )}
            </Command>

            {progress && (
                <p role="status" className="mt-2 flex items-center gap-2 text-[13px] text-gray-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {progress.total > 1 ? `Adding ${progress.done + 1} of ${progress.total}…` : "Adding…"}
                </p>
            )}
            {errors.length > 0 && (
                <ul role="alert" className="mt-2 space-y-1 text-[13px] text-red-600">
                    {errors.map(({ label, message }) => (
                        <li key={label} className="break-words">Couldn’t add {label}. {message}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}
