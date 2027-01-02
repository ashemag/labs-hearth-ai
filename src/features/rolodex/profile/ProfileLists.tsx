import { Plus, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { RolodexList } from "../types";
import { overlayEvents } from "./EditorActions";
import type { ChangeMembership } from "./model";

interface ProfileListsProps {
    contactId: number;
    lists: RolodexList[];
    onChangeMembership: ChangeMembership;
}

export default function ProfileLists({ contactId, lists, onChangeMembership }: ProfileListsProps) {
    const joined: RolodexList[] = [];
    const available: RolodexList[] = [];
    for (const list of lists) (list.member_ids.includes(contactId) ? joined : available).push(list);

    return (
        <section>
            <h3 className="mb-3 text-[13px] font-medium text-gray-500 dark:text-gray-400">Lists</h3>
            <div className="flex flex-wrap gap-2">
                {joined.map((list) => (
                    <span
                        key={list.id} className="group/list inline-flex max-w-full items-center rounded-full pl-2.5 text-xs font-medium"
                        style={list.emoji ? { backgroundColor: "#f3f4f6", color: "#6b7280" } : { backgroundColor: `${list.color}20`, color: list.color }}
                    >
                        <span className="truncate">{list.emoji && `${list.emoji} `}{list.name}</span>
                        <button
                            onClick={() => onChangeMembership(list.id, [contactId], "remove")} aria-label={`Remove from ${list.name}`}
                            className="rounded-r-full px-1.5 py-1 transition-colors hover:text-red-500 focus-visible:opacity-100 group-hover/list:opacity-100 [@media(hover:hover)]:opacity-0"
                        >
                            <X className="h-3 w-3" />
                        </button>
                    </span>
                ))}
                {available.length > 0 && (
                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger className="inline-flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-500 hover:border-gray-400 hover:text-gray-700 dark:border-gray-700 dark:hover:text-gray-300">
                            <Plus className="h-3 w-3" /> Add to list
                        </DropdownMenuTrigger>
                        <DropdownMenuContent {...overlayEvents} align="start" collisionPadding={12}
                            className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] min-w-[160px] max-w-[min(20rem,calc(100vw-24px))] overflow-y-auto rounded-lg">
                            {available.map((list) => (
                                <DropdownMenuItem key={list.id} onSelect={() => onChangeMembership(list.id, [contactId], "add")}>
                                    {list.emoji || <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: list.color }} />}
                                    <span className="truncate">{list.name}</span>
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
                {!lists.length && <span className="text-sm italic text-gray-400">No lists created yet</span>}
            </div>
        </section>
    );
}
