"use client";

import { useState, type ReactNode } from "react";
import { Check, CheckCircle2, ChevronRight, Eye, Filter, Loader2, Merge, Plus, ThumbsDown, Trash2, X } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isFunnel, notStartedLabel } from "../funnel";
import type { ActiveList } from "../grouping";
import type { Contact, ContextMenuState, RolodexList } from "../types";

interface ContactContextMenuProps {
    position: ContextMenuState;
    contacts: Contact[];
    selectedContacts: Set<number>;
    lists: RolodexList[];
    activeList: ActiveList;
    merging: boolean;
    togglingHiddenFor: number | null;
    onClose: () => void;
    onAddTodo: (contact: Contact) => void;
    onMerge: () => void;
    onDelete: (contact: Contact) => void;
    onToggleHidden: (contact: Contact) => void;
    onChangeStage: (ids: number[], stageId: number | null) => void;
    onChangeMembership: (listId: number, ids: number[], action: "add" | "remove") => void;
}

const item = "cursor-pointer rounded-none px-3 py-1.5 text-gray-700 focus:bg-gray-50 dark:text-gray-300 dark:focus:bg-gray-800";
const separator = "mx-0 bg-gray-100 dark:bg-gray-800";

function MenuSection({ label, icon, open, onToggle, children }: {
    label: string;
    icon: ReactNode;
    open: boolean;
    onToggle: () => void;
    children: ReactNode;
}) {
    return (
        <>
            <DropdownMenuItem
                className={item}
                aria-expanded={open}
                onSelect={(event) => {
                    event.preventDefault();
                    onToggle();
                }}
            >
                {icon}
                <span className="flex-1">{label}</span>
                <ChevronRight className={cn("text-gray-400 transition-transform", open && "rotate-90")} />
            </DropdownMenuItem>
            {open && (
                <div role="group" aria-label={label} className="max-h-40 overflow-y-auto border-t border-gray-100 py-1 dark:border-gray-800">
                    {children}
                </div>
            )}
        </>
    );
}

export default function ContactContextMenu({
    position, contacts, selectedContacts, lists, activeList, merging, togglingHiddenFor,
    onClose, onAddTodo, onMerge, onDelete, onToggleHidden, onChangeStage, onChangeMembership,
}: ContactContextMenuProps) {
    const [section, setSection] = useState<"stages" | "lists" | null>(null);
    const ids = Array.from(selectedContacts);
    const contact = ids.length === 1 ? contacts.find((person) => person.id === ids[0]) : undefined;
    const currentList = lists.find((list) => list.id === activeList);
    const members = currentList?.member_ids.filter((id) => selectedContacts.has(id)) ?? [];
    if (!ids.length || (!contact && ids.length !== 2 && !lists.length)) return null;

    return (
        <DropdownMenu open modal={false} onOpenChange={(open) => { if (!open) onClose(); }}>
            {/* Anchor at the pointer and let Radix reposition the menu as sections expand. */}
            <DropdownMenuTrigger asChild>
                <span aria-hidden className="pointer-events-none fixed h-0 w-0" style={{ left: position.x, top: position.y }} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
                data-rolodex-context-menu="true"
                aria-labelledby={undefined}
                aria-label="Contact actions"
                align="start"
                sideOffset={0}
                collisionPadding={12}
                sticky="always"
                loop
                className="max-h-[min(520px,var(--radix-dropdown-menu-content-available-height))] min-w-[184px] max-w-[min(20rem,calc(100vw-24px))] overflow-y-auto rounded-lg border-gray-200 bg-white px-0 py-1 shadow-xl dark:border-gray-700 dark:bg-gray-900"
                onClick={(event) => event.stopPropagation()}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (document.activeElement !== document.body) return;
                    const trigger = document.querySelector<HTMLElement>(
                        `[data-contact-id="${position.contactId}"] [data-rolodex-menu-trigger]`
                    );
                    trigger?.focus({ preventScroll: true });
                }}
            >
                {contact && (
                    <DropdownMenuItem className={item} onSelect={() => onAddTodo(contact)}>
                        <CheckCircle2 /> Add To Do
                    </DropdownMenuItem>
                )}
                {ids.length === 2 && (
                    <DropdownMenuItem className={item} disabled={merging} onSelect={onMerge}>
                        {merging ? <Loader2 className="animate-spin" /> : <Merge />} Merge contacts
                    </DropdownMenuItem>
                )}
                {currentList && members.length > 0 && (
                    <DropdownMenuItem className={item} onSelect={() => onChangeMembership(currentList.id, members, "remove")}>
                        <X />
                        <span className="truncate">
                            Remove {members.length > 1 && `${members.length} `}from {currentList.name}
                        </span>
                    </DropdownMenuItem>
                )}
                {isFunnel(currentList) && members.length > 0 && (
                    <MenuSection
                        icon={<Filter />}
                        label="Move to stage"
                        open={section === "stages"}
                        onToggle={() => setSection(section === "stages" ? null : "stages")}
                    >
                        {[{ id: null, name: notStartedLabel }, ...currentList.stages].map((stage) => (
                            <DropdownMenuItem
                                key={stage.id ?? "none"}
                                className={cn(item, "pl-9")}
                                onSelect={() => onChangeStage(members, stage.id)}
                            >
                                <span className="truncate">{stage.name}</span>
                            </DropdownMenuItem>
                        ))}
                    </MenuSection>
                )}
                {ids.length === 2 && lists.length > 0 && <DropdownMenuSeparator className={separator} />}
                {lists.length > 0 && (
                    <MenuSection
                        icon={<Plus />}
                        label="Add to list"
                        open={section === "lists"}
                        onToggle={() => setSection(section === "lists" ? null : "lists")}
                    >
                        {lists.map((list) => {
                            const present = new Set(list.member_ids);
                            const missing = ids.filter((id) => !present.has(id));
                            const allInList = missing.length === 0;
                            return (
                                <DropdownMenuItem
                                    key={list.id}
                                    className={cn(item, "pl-9")}
                                    aria-label={`${allInList ? "Remove from" : "Add to"} ${list.name}`}
                                    onSelect={() => allInList
                                        ? onChangeMembership(list.id, ids, "remove")
                                        : onChangeMembership(list.id, missing, "add")}
                                >
                                    {list.emoji || <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: list.color }} />}
                                    <span className="flex-1 truncate">{list.name}</span>
                                    {allInList && <Check className="text-green-500" />}
                                    {!allInList && missing.length < ids.length && <span className="text-xs text-gray-400">partial</span>}
                                </DropdownMenuItem>
                            );
                        })}
                    </MenuSection>
                )}
                {contact && (
                    <>
                        <DropdownMenuSeparator className={separator} />
                        <DropdownMenuItem
                            className={item}
                            disabled={togglingHiddenFor === contact.id}
                            onSelect={() => onToggleHidden(contact)}
                        >
                            {togglingHiddenFor === contact.id ? <Loader2 className="animate-spin" /> : contact.hidden ? <Eye /> : <ThumbsDown />}
                            {contact.hidden ? "Unhide contact" : "Negative - auto-hide"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className={separator} />
                        <DropdownMenuItem
                            className={cn(item, "text-red-600 focus:bg-red-50 focus:text-red-600 dark:text-red-400 dark:focus:bg-red-900/20")}
                            onSelect={() => onDelete(contact)}
                        >
                            <Trash2 /> Delete contact
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
