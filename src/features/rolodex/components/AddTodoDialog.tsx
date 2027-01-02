import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorMessage, requestJson } from "@/lib/request";
import type { Contact, Todo } from "../types";
import { upsertTodo } from "../todos";

interface AddTodoDialogProps {
    contact: Pick<Contact, "id" | "name">;
    setTodos: React.Dispatch<React.SetStateAction<Todo[]>>;
    onClose: () => void;
}

export default function AddTodoDialog({ contact, setTodos, onClose }: AddTodoDialogProps) {
    const [task, setTask] = useState("");
    const [dueDate, setDueDate] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (saving || !task.trim()) return;
        setSaving(true);
        setError("");
        try {
            const { todo } = await requestJson<{ todo: Todo }>("/api/rolodex/todos", "POST", {
                people_id: contact.id, task: task.trim(), due_date: dueDate || null,
            });
            setTodos((current) => upsertTodo(current, todo));
            onClose();
        } catch (error) {
            setError(errorMessage(error));
            setSaving(false);
        }
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
            <DialogContent className="block max-w-md rounded-2xl bg-white shadow-2xl dark:bg-gray-900">
                <div className="flex items-center justify-between mb-4">
                    <DialogTitle className="text-lg font-semibold tracking-tight text-gray-900 dark:text-white">
                        Add To Do
                    </DialogTitle>
                    <button
                        aria-label="Close Add To Do"
                        disabled={saving}
                        onClick={onClose}
                        className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <DialogDescription className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                    For: <span className="font-medium text-gray-900 dark:text-white">{contact.name}</span>
                </DialogDescription>

                <form className="space-y-4" onSubmit={submit}>
                    <div>
                        <input
                            type="text"
                            disabled={saving}
                            aria-label="Task"
                            value={task}
                            onChange={(e) => setTask(e.target.value)}
                            placeholder="What needs to be done?"
                            autoFocus
                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:border-transparent"
                        />
                    </div>

                    <div>
                        <label htmlFor="due-date" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                            Due date (optional)
                        </label>
                        <input
                            id="due-date"
                            disabled={saving}
                            type="date"
                            value={dueDate}
                            onChange={(e) => setDueDate(e.target.value)}
                            className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gray-600 focus:border-transparent"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={saving || !task.trim()}
                        className="w-full py-3 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                        <Plus className="h-4 w-4" />
                        Add To Do
                    </button>
                    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                </form>
            </DialogContent>
        </Dialog>
    );
}
