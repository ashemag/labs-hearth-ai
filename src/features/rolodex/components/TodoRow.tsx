import { useState } from "react";
import { Calendar, Check, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDueDate } from "../todos";
import type { Contact, Todo } from "../types";
import type { useRolodexTodos } from "../hooks/useRolodexTodos";
import { ContactAvatar } from "./ContactGroups";

interface TodoRowProps {
    todo: Todo;
    contact?: Contact;
    pending: boolean;
    onUpdate: ReturnType<typeof useRolodexTodos>["update"];
    onNavigate: (id: number) => void;
}

export default function TodoRow({ todo, contact, pending, onUpdate, onNavigate }: TodoRowProps) {
    const [draft, setDraft] = useState<string | null>(null);
    const label = formatDueDate(todo.dueDate);

    return (
        <div className={cn("group flex items-start gap-3 rounded-xl border p-3 transition-colors",
            todo.completed ? "border-transparent opacity-70" : "border-gray-100 bg-gray-50 hover:border-gray-200 dark:border-gray-800 dark:bg-gray-800/50"
        )}>
            <button
                aria-label={(todo.completed ? "Reopen " : "Complete ") + todo.task}
                disabled={pending}
                onClick={() => onUpdate(todo.id, { completed: !todo.completed })}
                className="mt-0.5 shrink-0 text-gray-700 hover:text-green-600 disabled:opacity-50 dark:text-gray-400"
            >
                {todo.completed ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <div className="h-5 w-5 rounded-full border-2 border-current" />}
            </button>
            <div className="min-w-0 flex-1">
                <p className={cn("break-words text-sm text-gray-900 dark:text-gray-100", todo.completed && "line-through")}>
                    {todo.task}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <button
                        onClick={() => onNavigate(todo.contactId)}
                        className="flex min-w-0 items-center gap-1.5 font-medium text-gray-700 hover:underline dark:text-gray-400"
                    >
                        {contact && <ContactAvatar contact={contact} size="sm" />}
                        <span className="truncate">{contact?.name || todo.contactName}</span>
                    </button>
                    {todo.completed ? (
                        todo.dueDate && <span className="text-gray-500">{label}</span>
                    ) : draft !== null ? (
                        <form
                            className="flex items-center gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void onUpdate(todo.id, { dueDate: draft });
                                setDraft(null);
                            }}
                        >
                            <input
                                type="date"
                                aria-label="Due date"
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                className="rounded-lg border border-gray-200 bg-white px-2 py-1 dark:bg-gray-800"
                                autoFocus
                            />
                            <button aria-label="Save due date" className="p-1 text-green-600">
                                <Check className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" aria-label="Cancel due date" onClick={() => setDraft(null)} className="p-1 text-gray-400">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </form>
                    ) : (
                        <button
                            disabled={pending}
                            onClick={() => setDraft(todo.dueDate)}
                            className={cn("flex items-center gap-1 rounded-full px-2 py-0.5",
                                label === "Overdue" ? "bg-red-100 text-red-600" : "bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-700"
                            )}
                        >
                            <Calendar className="h-3 w-3" />
                            {label}
                        </button>
                    )}
                </div>
            </div>
            <button
                disabled={pending}
                aria-label={"Delete " + todo.task}
                onClick={() => onUpdate(todo.id, "delete")}
                className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
            >
                <X className="h-4 w-4" />
            </button>
        </div>
    );
}
