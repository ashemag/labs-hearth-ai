import { useMemo, useState } from "react";
import { ChevronsUpDown, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useResource } from "../hooks/useResource";
import type { SettingsContact } from "../types";
import Spinner from "./Spinner";

const maxResults = 20;

/** Keep one sorted list for all the matching controls in a section. */
export function useContacts() {
    const { data, error, reload } = useResource<{ contacts: SettingsContact[] }>("/api/rolodex/contacts");
    const contacts = useMemo(
        () => data && [...(data.contacts ?? [])].sort((a, b) =>
            (b.last_touchpoint ? Date.parse(b.last_touchpoint) : 0) - (a.last_touchpoint ? Date.parse(a.last_touchpoint) : 0)),
        [data]
    );
    return { contacts, error, reload };
}

interface ContactComboboxProps {
    /** Who is being matched, for the button's accessible name. */
    label: string;
    /** Offered as the new contact's name until the person types one. */
    defaultName: string | null;
    contacts: ReturnType<typeof useContacts>;
    pending: boolean;
    disabled?: boolean;
    onSelect: (contact: SettingsContact) => void;
    onCreate: (name: string) => void;
}

export default function ContactCombobox({
    label, defaultName, contacts: { contacts, error, reload }, pending, disabled, onSelect, onCreate,
}: ContactComboboxProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const query = search.trim();
    const newName = query || defaultName?.trim();
    const results = useMemo(() => {
        if (!open || !contacts) return [];
        const term = query.toLowerCase();
        const matches = term ? contacts.filter(contact => contact.name.toLowerCase().includes(term)) : contacts;
        return matches.slice(0, maxResults);
    }, [contacts, open, query]);

    const close = (action: () => void) => {
        setOpen(false);
        setSearch("");
        action();
    };

    return (
        <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setSearch(""); }}>
            <PopoverTrigger asChild>
                <Button variant="outline" disabled={pending || disabled} aria-label={`Match ${label} to a contact`}>
                    {pending ? <Spinner /> : null}
                    Match
                    <ChevronsUpDown aria-hidden="true" className="h-3.5 w-3.5 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="settings-theme w-72 rounded-lg border-0 p-0 ring-1 ring-foreground/10">
                <Command shouldFilter={false} label="Contacts">
                    <CommandInput value={search} onValueChange={setSearch} placeholder="Search contacts…" />
                    <CommandList className="max-h-64">
                        {results.length > 0 && (
                            <CommandGroup>
                                {results.map(contact => {
                                    const image = contact.custom_profile_image_url
                                        || contact.x_profile?.profile_image_url
                                        || contact.linkedin_profile?.profile_image_url;
                                    return (
                                        <CommandItem key={contact.id} value={String(contact.id)} onSelect={() => close(() => onSelect(contact))}>
                                            <Avatar className="h-6 w-6">
                                                {image && <AvatarImage src={image} alt="" className="object-cover" />}
                                                <AvatarFallback className="text-[10px]">{contact.name.charAt(0).toUpperCase()}</AvatarFallback>
                                            </Avatar>
                                            <span className="truncate">{contact.name}</span>
                                        </CommandItem>
                                    );
                                })}
                            </CommandGroup>
                        )}
                        {results.length === 0 && (
                            <p role="status" className="px-3 py-6 text-center text-sm text-muted-foreground">
                                {error ? "Could not load contacts." : contacts ? "No contacts found." : "Loading contacts…"}
                            </p>
                        )}
                        <CommandSeparator alwaysRender />
                        <CommandGroup>
                            {error && <CommandItem value="retry" onSelect={() => void reload()}>Try again</CommandItem>}
                            <CommandItem value="create" disabled={!newName} onSelect={() => newName && close(() => onCreate(newName))}>
                                <UserPlus aria-hidden="true" />
                                <span className="truncate">
                                    {newName ? `Create “${newName}”` : "Type a name to create a contact"}
                                </span>
                            </CommandItem>
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
