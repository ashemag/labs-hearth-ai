import { useRef, useState } from "react";
import { ChevronDown, Compass, EyeOff, Filter, Home, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorMessage } from "@/lib/request";
import { cn } from "@/lib/utils";
import type { ActiveList } from "../grouping";
import type { ListUpdates, RolodexList } from "../types";
import DeleteListDialog from "./DeleteListDialog";
import EditListDialog from "./EditListDialog";
import ListMenu from "./ListMenu";

interface ListTabsProps {
    lists: RolodexList[];
    activeList: ActiveList;
    setActiveList: (list: ActiveList) => void;
    onCreateList: (input: ListUpdates) => Promise<RolodexList>;
    onUpdateList: (listId: number, updates: ListUpdates) => Promise<void>;
    onTogglePin: (list: RolodexList) => void;
    defaultListId: number | null;
    onToggleDefault: (list: RolodexList) => void;
    onDeleteList: (listId: number) => Promise<void>;
    hiddenListIds: Set<number>;
    setHiddenListIds: React.Dispatch<React.SetStateAction<Set<number>>>;
    onDiscover: () => void;
}

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-gray-900";
const menuRow = `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-gray-900 transition-colors hover:bg-gray-50 ${focusRing}`;

export default function ListTabs({
    lists,
    activeList,
    setActiveList,
    onCreateList,
    onUpdateList,
    onTogglePin,
    defaultListId,
    onToggleDefault,
    onDeleteList,
    hiddenListIds,
    setHiddenListIds,
    onDiscover,
}: ListTabsProps) {
    const [showNewListInput, setShowNewListInput] = useState(false);
    const [newListName, setNewListName] = useState("");
    const [creatingList, setCreatingList] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [tabMenuOpen, setTabMenuOpen] = useState(false);
    // The list stays set while a dialog closes, so its text doesn't vanish mid-fade.
    const [dialog, setDialog] = useState<{ kind: "edit" | "delete"; list: RolodexList; open: boolean } | null>(null);
    const [creatingFunnel, setCreatingFunnel] = useState(false);
    const listsTriggerRef = useRef<HTMLButtonElement>(null);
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

    const openDialog = (kind: "edit" | "delete", list: RolodexList) => {
        setMenuOpen(false);
        setDialog({ kind, list, open: true });
    };
    const closeDialog = () => setDialog((current) => current && { ...current, open: false });
    const focusListsTrigger = (event: Event) => {
        // The menu that opened the dialog may be gone by now.
        event.preventDefault();
        listsTriggerRef.current?.focus();
    };

    return (
        <div className="relative flex min-w-0 items-center gap-2 sm:flex-1">
            <nav
                aria-label="Lists"
                className="-mx-1 flex min-w-0 items-center gap-5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {tabs.map(({ id, label, list }) => {
                    const isActive = activeList === id;
                    return (
                        <div key={id} className="flex shrink-0 items-center gap-1">
                            <button
                                type="button"
                                aria-current={isActive ? "true" : undefined}
                                onClick={() => setActiveList(id)}
                                onContextMenu={list && ((e) => {
                                    e.preventDefault();
                                    setActiveList(list.id);
                                    setTabMenuOpen(true);
                                })}
                                className={cn(
                                    "whitespace-nowrap rounded py-1 text-sm font-medium transition-colors",
                                    focusRing,
                                    isActive ? "text-gray-900" : "text-gray-500 hover:text-gray-900"
                                )}
                            >
                                {list?.emoji ? `${list.emoji} ` : ""}{label}
                            </button>
                            {isActive && list && (
                                <ListMenu
                                    list={list}
                                    open={tabMenuOpen}
                                    onOpenChange={setTabMenuOpen}
                                    onEdit={() => openDialog("edit", list)}
                                    onDelete={() => openDialog("delete", list)}
                                    onTogglePin={() => onTogglePin(list)}
                                    isDefault={list.id === defaultListId}
                                    onToggleDefault={() => onToggleDefault(list)}
                                    className="h-7 w-7"
                                />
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
                <PopoverTrigger ref={listsTriggerRef} className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900 data-[state=open]:bg-gray-50 data-[state=open]:text-gray-900", focusRing)}>
                    Lists
                    <ChevronDown className="h-3.5 w-3.5" />
                </PopoverTrigger>
                <PopoverContent
                    align="start"
                    className="w-72 rounded-xl border-gray-200 p-1.5 shadow-lg shadow-gray-900/5"
                >
                    {lists.length > 0 && (
                        <>
                            <div className="max-h-72 overflow-y-auto">
                                {lists.map((list) => {
                                    const isHidden = hiddenListIds.has(list.id);
                                    return (
                                        <div key={list.id} className="flex items-center rounded-lg hover:bg-gray-50">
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
                                                <span className="tabular-nums text-gray-500">{list.member_count}</span>
                                            </button>
                                            {list.id === defaultListId && (
                                                <Home className="mr-1 h-3.5 w-3.5 shrink-0 text-gray-500" aria-label="Default view" />
                                            )}
                                            {isHidden && (
                                                <EyeOff className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-label="Hidden" />
                                            )}
                                            <ListMenu
                                                list={list}
                                                onEdit={() => openDialog("edit", list)}
                                                onDelete={() => openDialog("delete", list)}
                                                onTogglePin={() => onTogglePin(list)}
                                                isDefault={list.id === defaultListId}
                                                onToggleDefault={() => onToggleDefault(list)}
                                                isHidden={isHidden}
                                                onToggleHidden={() => setHiddenListIds((prev) => {
                                                    const next = new Set(prev);
                                                    if (!next.delete(list.id)) next.add(list.id);
                                                    return next;
                                                })}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mx-2.5 my-1.5 border-t border-gray-200" />
                        </>
                    )}

                    {showNewListInput ? (
                        <form
                            onSubmit={async (e) => {
                                e.preventDefault();
                                if (!newListName.trim() || creatingList) return;
                                setCreatingList(true);
                                try {
                                    await onCreateList({ name: newListName.trim() });
                                    closeNewList();
                                    setMenuOpen(false);
                                } catch (error) {
                                    toast.error(errorMessage(error));
                                } finally {
                                    setCreatingList(false);
                                }
                            }}
                            className="flex items-center gap-2 px-2.5 py-1"
                        >
                            <input
                                autoFocus
                                aria-label="New list name"
                                disabled={creatingList}
                                value={newListName}
                                onChange={(e) => setNewListName(e.target.value)}
                                placeholder="List name"
                                className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-gray-900 outline-none placeholder:text-gray-500"
                            />
                            <button
                                type="submit"
                                disabled={!newListName.trim() || creatingList}
                                className={cn("flex h-7 items-center rounded-lg bg-gray-900 px-2.5 text-xs font-medium text-white transition-opacity disabled:opacity-30", focusRing)}
                            >
                                {creatingList ? <Loader2 className="h-3 w-3 animate-spin" /> : "Create"}
                            </button>
                        </form>
                    ) : (
                        <button type="button" onClick={() => setShowNewListInput(true)} className={menuRow}>
                            <Plus className="h-4 w-4 text-gray-500" />
                            New list
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            setMenuOpen(false);
                            setCreatingFunnel(true);
                        }}
                        className={menuRow}
                    >
                        <Filter className="h-4 w-4 text-gray-500" />
                        New funnel
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setMenuOpen(false);
                            onDiscover();
                        }}
                        className={menuRow}
                    >
                        <Compass className="h-4 w-4 text-gray-500" />
                        Discover people on X
                    </button>
                </PopoverContent>
            </Popover>

            <EditListDialog
                open={creatingFunnel}
                onClose={() => setCreatingFunnel(false)}
                onSave={async (input) => { await onCreateList(input); }}
                onCloseAutoFocus={focusListsTrigger}
            />
            {dialog?.kind === "edit" && (
                <EditListDialog
                    list={dialog.list}
                    open={dialog.open}
                    onClose={closeDialog}
                    onSave={(updates) => onUpdateList(dialog.list.id, updates)}
                    onCloseAutoFocus={focusListsTrigger}
                />
            )}
            {dialog?.kind === "delete" && (
                <DeleteListDialog
                    list={dialog.list}
                    open={dialog.open}
                    onClose={closeDialog}
                    onDelete={async () => {
                        await onDeleteList(dialog.list.id);
                        toast(`Deleted “${dialog.list.name}”`);
                    }}
                    onCloseAutoFocus={focusListsTrigger}
                />
            )}
        </div>
    );
}
