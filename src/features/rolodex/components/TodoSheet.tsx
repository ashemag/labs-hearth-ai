import { useMemo, useState } from "react";
import { X, Search, CheckCircle2, ChevronRight, PanelRightClose } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/Sheet";
import { useRolodexTodos } from "../hooks/useRolodexTodos";
import { dateFilters, filterTodos, type DueDateFilter } from "../todos";
import type { Todo, Contact } from "../types";
import { ContactAvatar } from "./ContactGroups";
import TodoRow from "./TodoRow";

interface TodoSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    todos: Todo[];
    setTodos: React.Dispatch<React.SetStateAction<Todo[]>>;
    contacts: Contact[];
    onNavigateToContact: (contactId: number) => void;
}

export default function TodoSheet({ open, onOpenChange, todos: saved, setTodos, contacts, onNavigateToContact }: TodoSheetProps) {
    const { todos, changes, update } = useRolodexTodos(saved, setTodos);
    const [completedTodosExpanded, setCompletedTodosExpanded] = useState(false);
    const [contactId, setContactId] = useState<number | null>(null);
    const [query, setQuery] = useState("");
    const [searching, setSearching] = useState(false);
    const [dateFilter, setDateFilter] = useState<DueDateFilter>("all");
    const byId = useMemo(() => new Map(contacts.map((contact) => [contact.id, contact])), [contacts]);
    const selected = contactId ? byId.get(contactId) : undefined;
    const counts = useMemo(() => {
        const result = new Map<number, number>();
        for (const todo of todos) result.set(todo.contactId, (result.get(todo.contactId) ?? 0) + 1);
        return result;
    }, [todos]);
    const matches = searching && query ? contacts.filter((contact) =>
        counts.has(contact.id) && contact.name.toLowerCase().includes(query.toLowerCase())
    ).slice(0, 8) : [];
    const filteredTodos = filterTodos(todos, selected?.id ?? null, dateFilter);
    const activeTodos = filteredTodos.filter((todo) => !todo.completed);
    const completedTodos = filteredTodos.filter((todo) => todo.completed);

    function clearFilters() {
        setContactId(null);
        setQuery("");
        setDateFilter("all");
    }

    function renderTodo(todo: Todo) {
        return (
            <TodoRow
                key={todo.id}
                todo={todo}
                pending={changes.has(todo.id)}
                contact={byId.get(todo.contactId)}
                onUpdate={update}
                onNavigate={(id) => { onOpenChange(false); onNavigateToContact(id); }}
            />
        );
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange} defaultOpen>
            <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                    <button
                        onClick={() => onOpenChange(false)}
                        className="p-1 -ml-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        aria-label="Collapse panel"
                    >
                        <PanelRightClose className="h-5 w-5" />
                    </button>
                    To Do
                </SheetTitle>
                <SheetDescription>
                    {todos.filter(t => !t.completed).length} active · {todos.filter(t => t.completed).length} completed
                </SheetDescription>
            </SheetHeader>
            <SheetContent className="p-4">
                {/* Filters */}
                {todos.length > 0 && (
                    <div className="space-y-3 mb-4">
                        {/* Name search with autocomplete */}
                        <div
                            className="relative"
                            onBlur={(event) => {
                                if (!event.currentTarget.contains(event.relatedTarget)) setSearching(false);
                            }}
                        >
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => {
                                    setQuery(e.target.value);
                                    setSearching(true);
                                }}
                                onFocus={() => setSearching(true)}
                                placeholder="Filter by contact..."
                                className="w-full pl-9 pr-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-600/50 focus:border-transparent"
                            />
                            {searching && query && (
                                <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 max-h-48 overflow-y-auto z-20">
                                    {!matches.length && (
                                        <div className="p-3 text-sm text-gray-500">No matching contacts</div>
                                    )}
                                    {matches.map((contact) => (
                                        <button
                                            key={contact.id}
                                            onClick={() => {
                                                setContactId(contact.id);
                                                setQuery("");
                                                setSearching(false);
                                            }}
                                            className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-gray-700"
                                        >
                                            <ContactAvatar contact={contact} size="sm" />
                                            <span className="flex-1 truncate text-sm">{contact.name}</span>
                                            <span className="text-xs text-gray-400">{counts.get(contact.id)} todos</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {selected && (
                            <button
                                onClick={() => setContactId(null)}
                                aria-label="Remove contact filter"
                                className="flex items-center gap-1.5 rounded-full bg-gray-100 px-2 py-1 text-xs dark:bg-gray-800"
                            >
                                <ContactAvatar contact={selected} size="sm" />
                                {selected.name}
                                <X className="h-3 w-3" />
                            </button>
                        )}

                        {/* Due date filter pills */}
                        <div className="flex flex-wrap gap-1.5">
                            {dateFilters.map((filter) => (
                                <button
                                    key={filter.value}
                                    aria-pressed={filter.value === dateFilter}
                                    onClick={() => setDateFilter(filter.value)}
                                    className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${dateFilter === filter.value
                                        ? filter.value === "overdue"
                                            ? "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300"
                                            : "bg-gray-100 dark:bg-gray-800/40 text-gray-700 dark:text-gray-300"
                                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                                        }`}
                                >
                                    {filter.label}
                                </button>
                            ))}
                        </div>

                        {/* Active filter count */}
                        {(selected || dateFilter !== "all") && (
                            <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                                <span>
                                    Showing {filteredTodos.length} of {todos.length} todos
                                </span>
                                <button
                                    onClick={clearFilters}
                                    className="text-gray-700 dark:text-gray-400 hover:underline"
                                >
                                    Clear filters
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {todos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <CheckCircle2 className="h-12 w-12 text-gray-300 dark:text-gray-600 mb-3" />
                        <p className="text-sm text-gray-500 dark:text-gray-400">No todos yet</p>
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                            Add a todo from a contact&apos;s dropdown menu
                        </p>
                    </div>
                ) : filteredTodos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <Search className="h-12 w-12 text-gray-300 dark:text-gray-600 mb-3" />
                        <p className="text-sm text-gray-500 dark:text-gray-400">No matching todos</p>
                        <button
                            onClick={clearFilters}
                            className="text-xs text-gray-700 dark:text-gray-400 hover:underline mt-1"
                        >
                            Clear filters
                        </button>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {activeTodos.map(renderTodo)}
                        {/* Empty state when no active todos but there are completed ones */}
                        {activeTodos.length === 0 && completedTodos.length > 0 && (
                            <div className="flex flex-col items-center justify-center py-8 text-center">
                                <CheckCircle2 className="h-10 w-10 text-green-400 dark:text-green-600 mb-2" />
                                <p className="text-sm text-gray-500 dark:text-gray-400">All caught up!</p>
                            </div>
                        )}

                        {/* Completed Todos Section */}
                        {completedTodos.length > 0 && (
                            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                                <button
                                    onClick={() => setCompletedTodosExpanded(!completedTodosExpanded)}
                                    className="flex items-center gap-2 w-full text-left text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors mb-2"
                                >
                                    <ChevronRight className={`h-4 w-4 transition-transform ${completedTodosExpanded ? "rotate-90" : ""}`} />
                                    <span>Completed</span>
                                    <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
                                        ({completedTodos.length})
                                    </span>
                                </button>

                                {completedTodosExpanded && (
                                    <div className="space-y-2">
                                        {completedTodos.map(renderTodo)}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}
