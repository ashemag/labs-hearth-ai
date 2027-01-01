import { useState } from "react";
import { ChevronDown, Compass, Eye, EyeOff, Loader2, MoreHorizontal, Pin, PinOff, Plus } from "lucide-react";
import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ActiveList } from "../grouping";
import type { RolodexList } from "../types";

interface ListTabsProps {
    lists: RolodexList[];
    activeList: ActiveList;
    setActiveList: (list: ActiveList) => void;
    showNewListInput: boolean;
    setShowNewListInput: (show: boolean) => void;
    newListName: string;
    setNewListName: (name: string) => void;
    creatingList: boolean;
    handleCreateList: () => Promise<void>;
    renamingListId: number | null;
    setRenamingListId: (id: number | null) => void;
    renameListValue: string;
    setRenameListValue: (value: string) => void;
    handleRenameList: (listId: number, name: string) => void;
    listPickerOpen: number | null;
    setListPickerOpen: (id: number | null) => void;
    handleUpdateListAppearance: (listId: number, updates: { color?: string; emoji?: string }) => void;
    setListContextMenu: (menu: { x: number; y: number; listId: number } | null) => void;
    hiddenListIds: Set<number>;
    setHiddenListIds: React.Dispatch<React.SetStateAction<Set<number>>>;
    handleToggleListPin: (listId: number, pinned: boolean) => void;
    onDiscover: () => void;
}

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-brand-orange";
const iconButton = `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-warm-600 transition-colors hover:bg-warm-100 hover:text-warm-900 ${focusRing}`;
const menuRow = `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-warm-900 transition-colors hover:bg-warm-100 ${focusRing}`;

export default function ListTabs({
    lists,
    activeList,
    setActiveList,
    showNewListInput,
    setShowNewListInput,
    newListName,
    setNewListName,
    creatingList,
    handleCreateList,
    renamingListId,
    setRenamingListId,
    renameListValue,
    setRenameListValue,
    handleRenameList,
    listPickerOpen,
    setListPickerOpen,
    handleUpdateListAppearance,
    setListContextMenu,
    hiddenListIds,
    setHiddenListIds,
    handleToggleListPin,
    onDiscover,
}: ListTabsProps) {
    const [menuOpen, setMenuOpen] = useState(false);
    const pickerList = lists.find((list) => list.id === listPickerOpen);
    // An unpinned list gets a tab while it is open, so it's clear what the page is showing.
    const tabs: { id: ActiveList; label: string; list?: RolodexList }[] = [
        { id: "curated", label: "Curated" },
        { id: "all", label: "All" },
        ...lists
            .filter((list) => list.pinned || list.id === activeList)
            .map((list) => ({ id: list.id, label: list.name, list })),
    ];

    const closeNewList = () => {
        setShowNewListInput(false);
        setNewListName("");
    };

    return (
        <div className="relative flex min-w-0 items-center gap-2 sm:flex-1">
            <nav
                aria-label="Lists"
                className="-mx-1 flex min-w-0 items-center gap-5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {tabs.map(({ id, label, list }) => {
                    const isActive = activeList === id;
                    if (list && renamingListId === list.id) {
                        return (
                            <input
                                key={id}
                                autoFocus
                                aria-label="List name"
                                value={renameListValue}
                                onChange={(e) => setRenameListValue(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") handleRenameList(list.id, renameListValue);
                                    if (e.key === "Escape") setRenamingListId(null);
                                }}
                                onBlur={() => handleRenameList(list.id, renameListValue)}
                                className="w-40 shrink-0 border-b border-warm-400 bg-transparent text-[17px] font-medium tracking-[-0.015em] text-warm-950 outline-none"
                            />
                        );
                    }
                    return (
                        <div key={id} className="flex shrink-0 items-center gap-1">
                            <button
                                type="button"
                                aria-current={isActive ? "true" : undefined}
                                onClick={() => setActiveList(id)}
                                onContextMenu={list && ((e) => {
                                    e.preventDefault();
                                    setListContextMenu({ x: e.clientX, y: e.clientY, listId: list.id });
                                })}
                                className={cn(
                                    "whitespace-nowrap rounded py-1 text-[17px] font-medium tracking-[-0.015em] transition-colors",
                                    focusRing,
                                    isActive ? "text-warm-950" : "text-warm-600 hover:text-warm-900"
                                )}
                            >
                                {list?.emoji ? `${list.emoji} ` : ""}{label}
                            </button>
                            {isActive && list && (
                                <button
                                    type="button"
                                    data-rolodex-menu-trigger="true"
                                    aria-label={`Options for ${list.name}`}
                                    onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        setListContextMenu({
                                            x: Math.min(rect.left, window.innerWidth - 200),
                                            y: rect.bottom + 4,
                                            listId: list.id,
                                        });
                                    }}
                                    className={cn(iconButton, "h-7 w-7")}
                                >
                                    <MoreHorizontal className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    );
                })}
            </nav>

            <Popover
                open={menuOpen}
                onOpenChange={(open) => {
                    setMenuOpen(open);
                    if (!open) closeNewList();
                }}
            >
                <PopoverTrigger className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-warm-600 transition-colors hover:bg-warm-100 hover:text-warm-900 data-[state=open]:bg-warm-100 data-[state=open]:text-warm-900", focusRing)}>
                    Lists
                    <ChevronDown className="h-3.5 w-3.5" />
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    className="w-72 rounded-xl border-warm-200 p-1.5 font-inter shadow-lg shadow-warm-900/5"
                >
                    {lists.length > 0 && (
                        <>
                            <div className="max-h-72 overflow-y-auto">
                                {lists.map((list) => {
                                    const isHidden = hiddenListIds.has(list.id);
                                    return (
                                        <div key={list.id} className="flex items-center rounded-lg hover:bg-warm-100">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActiveList(list.id);
                                                    setMenuOpen(false);
                                                }}
                                                className={cn(menuRow, "min-w-0 flex-1", isHidden && "opacity-50")}
                                            >
                                                <span className="flex w-4 shrink-0 justify-center">
                                                    {list.emoji || (
                                                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: list.color }} />
                                                    )}
                                                </span>
                                                <span className="truncate">{list.name}</span>
                                                <span className="tabular-nums text-warm-600">{list.member_count}</span>
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={isHidden ? `Show people in ${list.name}` : `Hide people in ${list.name}`}
                                                title={isHidden ? "Show these people" : "Hide these people"}
                                                onClick={() => setHiddenListIds((prev) => {
                                                    const next = new Set(prev);
                                                    if (!next.delete(list.id)) next.add(list.id);
                                                    return next;
                                                })}
                                                className={iconButton}
                                            >
                                                {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={list.pinned ? `Unpin ${list.name}` : `Pin ${list.name}`}
                                                title={list.pinned ? "Unpin from the top" : "Pin to the top"}
                                                onClick={() => handleToggleListPin(list.id, !list.pinned)}
                                                className={iconButton}
                                            >
                                                {list.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mx-2.5 my-1.5 border-t border-warm-200" />
                        </>
                    )}

                    {showNewListInput ? (
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                if (!newListName.trim() || creatingList) return;
                                await handleCreateList();
                                setMenuOpen(false);
                            }}
                            className="flex items-center gap-2 px-2.5 py-1"
                        >
                            <input
                                autoFocus
                                aria-label="New list name"
                                value={newListName}
                                onChange={(e) => setNewListName(e.target.value)}
                                placeholder="List name"
                                className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-warm-950 outline-none placeholder:text-warm-600"
                            />
                            <button
                                type="submit"
                                disabled={!newListName.trim() || creatingList}
                                className={cn("flex h-7 items-center rounded-lg bg-warm-950 px-2.5 text-xs font-medium text-white transition-opacity disabled:opacity-30", focusRing)}
                            >
                                {creatingList ? <Loader2 className="h-3 w-3 animate-spin" /> : "Create"}
                            </button>
                        </form>
                    ) : (
                        <button type="button" onClick={() => setShowNewListInput(true)} className={menuRow}>
                            <Plus className="h-4 w-4 text-warm-600" />
                            New list
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            setMenuOpen(false);
                            onDiscover();
                        }}
                        className={menuRow}
                    >
                        <Compass className="h-4 w-4 text-warm-600" />
                        Discover people on X
                    </button>
                </PopoverContent>
            </Popover>

            {pickerList && (
                <>
                    <div className="fixed inset-0 z-40" onClick={() => setListPickerOpen(null)} />
                    <div className="absolute left-0 top-full z-50 mt-2">
                        <Picker
                            data={data}
                            onEmojiSelect={(emoji: { native: string }) => {
                                handleUpdateListAppearance(pickerList.id, { emoji: emoji.native });
                                setListPickerOpen(null);
                            }}
                            theme="light"
                            previewPosition="none"
                            skinTonePosition="none"
                            perLine={8}
                        />
                        {pickerList.emoji && (
                            <button
                                type="button"
                                onClick={() => {
                                    handleUpdateListAppearance(pickerList.id, { emoji: "" });
                                    setListPickerOpen(null);
                                }}
                                className="mt-1 rounded-lg border border-warm-200 bg-white px-3 py-1.5 text-xs text-warm-700 hover:bg-warm-100"
                            >
                                Remove emoji
                            </button>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
