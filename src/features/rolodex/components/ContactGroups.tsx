"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { notStartedLabel } from "../funnel";
import { formatTimeAgo, type Contact, type RolodexList } from "../types";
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
    /** The open funnel, which gives every row a stage picker. */
    funnel?: RolodexList;
    onStageChange: (contactId: number, stageId: number | null) => void;
}

export function ContactAvatar({ contact, size = "default" }: { contact: Contact; size?: "default" | "sm" }) {
    const sizeClass = size === "sm" ? "h-6 w-6 text-[10px]" : "h-10 w-10 text-[13px]";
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
                className={cn("flex shrink-0 items-center justify-center rounded-full bg-gray-100 font-medium text-gray-600", sizeClass)}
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
            className={cn("shrink-0 rounded-full object-cover", sizeClass)}
        />
    );
}

const noStage = "none";

function StagePicker({ contact, stages, stageId, onChange }: {
    contact: Contact;
    stages: RolodexList["stages"];
    stageId: number | null;
    onChange: (contactId: number, stageId: number | null) => void;
}) {
    return (
        // Clicks in the menu bubble to the row through React, and would open the profile.
        <div className="w-28 shrink-0 sm:w-44" onClick={(e) => e.stopPropagation()}>
            <Select
                value={stageId ? String(stageId) : noStage}
                onValueChange={(value) => onChange(contact.id, value === noStage ? null : Number(value))}
            >
                <SelectTrigger
                    aria-label={`Stage for ${contact.name}`}
                    className={cn("bg-white text-[13px]", stageId ? "text-gray-900" : "text-gray-500")}
                >
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={noStage}>{notStartedLabel}</SelectItem>
                    {stages.map((stage) => (
                        <SelectItem key={stage.id} value={String(stage.id)}>{stage.name}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );
}

interface ContactRowProps {
    stages?: RolodexList["stages"];
    stageId: number | null;
    onStageChange: (contactId: number, stageId: number | null) => void;
    contact: Contact;
    isSelected: boolean;
    isOpen: boolean;
    showLastNote: boolean;
    onClick: (contactId: number, e: React.MouseEvent) => void;
    onMenu: (contactId: number, e: React.MouseEvent) => void;
    renderNoteWithMentions: (noteText: string) => React.ReactNode;
}

const ContactRow = memo(function ContactRow({
    stages,
    stageId,
    onStageChange,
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
                isSelected || isOpen ? "bg-gray-100" : "hover:bg-gray-50",
                contact.hidden && "opacity-50"
            )}
        >
            <ContactAvatar contact={contact} />

            <div className="min-w-0 flex-1">
                <button
                    type="button"
                    className="block max-w-full truncate rounded text-left text-sm font-medium text-gray-900 outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2"
                >
                    {contact.name}
                </button>
                {description && (
                    <p className="mt-0.5 truncate text-[13px] leading-5 text-gray-500">{description}</p>
                )}
                {note && (
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-gray-700">
                        {renderNoteWithMentions(note)}
                    </p>
                )}
            </div>

            {stages && (
                <StagePicker contact={contact} stages={stages} stageId={stageId} onChange={onStageChange} />
            )}

            {location && !stages && (
                <span className="hidden w-40 shrink-0 truncate text-[13px] text-gray-500 md:block" title={location}>
                    {location}
                </span>
            )}

            <time
                dateTime={lastActivity.toISOString()}
                title={`Last activity ${lastActivity.toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                className={cn(
                    "shrink-0 sm:w-[68px] text-right text-[13px] tabular-nums text-gray-500 transition-opacity [@media(hover:hover)]:group-focus-within/row:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-0",
                    stages && "hidden sm:block"
                )}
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
                className="-mr-2 -ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 outline-none transition hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-gray-900 [@media(hover:hover)]:absolute [@media(hover:hover)]:right-3 [@media(hover:hover)]:m-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100"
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
    funnel,
    onStageChange,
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
                            "border-t border-gray-200 py-2",
                            group.label && "lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:gap-8"
                        )}
                    >
                        {group.label && <h2 className="sticky top-[60px] z-10 -mx-3 self-start bg-white px-3 lg:mx-0 lg:px-0">
                            <button
                                type="button"
                                aria-expanded={!isCollapsed}
                                onClick={() => toggleGroup(group.key)}
                                className="group/label flex w-full items-center gap-2 rounded py-3 text-left text-[13px] leading-5 outline-none focus-visible:ring-2 focus-visible:ring-gray-900"
                            >
                                <span className="truncate font-medium text-gray-900">{group.label}</span>
                                <span className="tabular-nums text-gray-500">{group.contacts.length}</span>
                                <ChevronDown
                                    className={cn(
                                        "h-3.5 w-3.5 shrink-0 text-gray-500 transition",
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
                                        stages={funnel?.stages}
                                        stageId={funnel?.member_stages[contact.id] ?? null}
                                        onStageChange={onStageChange}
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
