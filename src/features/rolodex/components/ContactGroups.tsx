"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTimeAgo, type Contact } from "../types";
import {
    getContactDescription,
    getContactLocation,
    getLastActivity,
    getLatestNote,
    type ContactGroup,
} from "../grouping";

interface ContactGroupsProps {
    groups: ContactGroup[];
    selectedContacts: Set<number>;
    selectedContactId: number | null;
    showLastNote: boolean;
    onRowClick: (contactId: number, e: React.MouseEvent, orderedIds: number[]) => void;
    onRowMenu: (contactId: number, e: React.MouseEvent) => void;
    renderNoteWithMentions: (noteText: string) => React.ReactNode;
}

function ContactAvatar({ contact }: { contact: Contact }) {
    const imageUrl = contact.custom_profile_image_url
        || contact.x_profile?.profile_image_url
        || contact.linkedin_profile?.profile_image_url
        || null;
    const [imageFailed, setImageFailed] = useState(false);

    useEffect(() => {
        setImageFailed(false);
    }, [imageUrl]);

    if (!imageUrl || imageFailed) {
        const words = contact.name.trim().split(/\s+/);
        const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""]
            .map((word) => [...word][0] || "")
            .join("")
            .toUpperCase();
        return (
            <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warm-200 text-[13px] font-medium text-warm-700"
            >
                {initials}
            </span>
        );
    }

    return (
        <Image
            src={imageUrl}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            unoptimized
            onError={() => setImageFailed(true)}
            className="h-10 w-10 shrink-0 rounded-full object-cover"
        />
    );
}

interface ContactRowProps {
    contact: Contact;
    isSelected: boolean;
    isOpen: boolean;
    showLastNote: boolean;
    onClick: (contactId: number, e: React.MouseEvent) => void;
    onMenu: (contactId: number, e: React.MouseEvent) => void;
    renderNoteWithMentions: (noteText: string) => React.ReactNode;
}

const ContactRow = memo(function ContactRow({
    contact,
    isSelected,
    isOpen,
    showLastNote,
    onClick,
    onMenu,
    renderNoteWithMentions,
}: ContactRowProps) {
    const description = getContactDescription(contact);
    const location = getContactLocation(contact);
    const note = showLastNote ? getLatestNote(contact)?.note : null;
    const lastActivity = new Date(Math.min(getLastActivity(contact), Date.now()));

    return (
        <li
            data-contact-id={contact.id}
            // Clicks anywhere on the row, including Enter on the name button, land here.
            onClick={(e) => onClick(contact.id, e)}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => onMenu(contact.id, e)}
            className={cn(
                "group/row relative -mx-3 flex cursor-pointer select-none items-center gap-4 rounded-xl px-3 py-3 transition-colors duration-150",
                "[contain-intrinsic-size:auto_64px] [content-visibility:auto]",
                isSelected || isOpen ? "bg-warm-200/70" : "hover:bg-warm-100",
                contact.hidden && "opacity-50"
            )}
        >
            <ContactAvatar contact={contact} />

            <div className="min-w-0 flex-1">
                <button
                    type="button"
                    className="block max-w-full truncate rounded text-left text-[15px] font-medium leading-5 tracking-[-0.01em] text-warm-950 outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
                >
                    {contact.name}
                </button>
                {description && (
                    <p className="mt-0.5 truncate text-[13px] leading-5 text-warm-600">{description}</p>
                )}
                {note && (
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-warm-800">
                        {renderNoteWithMentions(note)}
                    </p>
                )}
            </div>

            {location && (
                <span className="hidden w-40 shrink-0 truncate text-[13px] text-warm-600 md:block" title={location}>
                    {location}
                </span>
            )}

            <time
                dateTime={lastActivity.toISOString()}
                title={`Last activity ${lastActivity.toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                className="shrink-0 sm:w-[68px] text-right text-[13px] tabular-nums text-warm-600 transition-opacity [@media(hover:hover)]:group-focus-within/row:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-0"
            >
                {formatTimeAgo(lastActivity.toISOString())}
            </time>

            <button
                type="button"
                data-rolodex-menu-trigger="true"
                aria-label={`Actions for ${contact.name}`}
                onClick={(e) => {
                    e.stopPropagation();
                    onMenu(contact.id, e);
                }}
                className="-mr-2 -ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-warm-600 outline-none transition hover:bg-warm-200 hover:text-warm-900 focus-visible:ring-2 focus-visible:ring-brand-orange [@media(hover:hover)]:absolute [@media(hover:hover)]:right-3 [@media(hover:hover)]:m-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100"
            >
                <MoreHorizontal className="h-4 w-4" />
            </button>
        </li>
    );
});

function ContactGroups({
    groups,
    selectedContacts,
    selectedContactId,
    showLastNote,
    onRowClick,
    onRowMenu,
    renderNoteWithMentions,
}: ContactGroupsProps) {
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

    // Shift-click selects a range in the order the rows appear on screen.
    const orderedIds = useMemo(
        () => [...new Set(groups.flatMap((group) => (
            collapsed.has(group.key) ? [] : group.contacts.map((contact) => contact.id)
        )))],
        [collapsed, groups]
    );
    const orderedIdsRef = useRef(orderedIds);
    orderedIdsRef.current = orderedIds;
    const handleClick = useCallback(
        (contactId: number, e: React.MouseEvent) => onRowClick(contactId, e, orderedIdsRef.current),
        [onRowClick]
    );

    const toggleGroup = (key: string) => {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (!next.delete(key)) next.add(key);
            return next;
        });
    };

    return (
        <div>
            {groups.map((group) => {
                const isCollapsed = collapsed.has(group.key);
                return (
                    <section
                        key={group.key}
                        aria-label={group.label ?? "Everyone, most recent first"}
                        className={cn(
                            "border-t border-warm-200 py-3",
                            group.label && "lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:gap-8"
                        )}
                    >
                        {group.label && <h2 className="sticky top-[60px] z-10 -mx-3 self-start bg-white px-3 lg:mx-0 lg:px-0">
                            <button
                                type="button"
                                aria-expanded={!isCollapsed}
                                onClick={() => toggleGroup(group.key)}
                                className="group/label flex w-full items-center gap-2 rounded py-3 text-left text-[13px] leading-5 outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                            >
                                <span className="truncate font-medium text-warm-900">{group.label}</span>
                                <span className="tabular-nums text-warm-600">{group.contacts.length}</span>
                                <ChevronDown
                                    className={cn(
                                        "h-3.5 w-3.5 shrink-0 text-warm-600 transition",
                                        isCollapsed
                                            ? "-rotate-90"
                                            : "opacity-0 group-hover/label:opacity-100 group-focus-visible/label:opacity-100"
                                    )}
                                />
                            </button>
                        </h2>}
                        {!isCollapsed && (
                            <ul className="min-w-0">
                                {group.contacts.map((contact) => (
                                    <ContactRow
                                        key={contact.id}
                                        contact={contact}
                                        isSelected={selectedContacts.has(contact.id)}
                                        isOpen={selectedContactId === contact.id}
                                        showLastNote={showLastNote}
                                        onClick={handleClick}
                                        onMenu={onRowMenu}
                                        renderNoteWithMentions={renderNoteWithMentions}
                                    />
                                ))}
                            </ul>
                        )}
                    </section>
                );
            })}
        </div>
    );
}

export default memo(ContactGroups);
