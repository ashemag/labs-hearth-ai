import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, requestJson } from "@/lib/request";
import { sortTodos, upsertTodo } from "../todos";
import type { Todo } from "../types";

type Change = { completed: boolean } | { dueDate: string } | "delete";

export function useRolodexTodos(saved: Todo[], setTodos: React.Dispatch<React.SetStateAction<Todo[]>>) {
    // Overlay pending edits on the latest server data. A failed request simply
    // drops its overlay, even if a realtime refresh arrived in the meantime.
    const pending = useRef(new Map<number, Change>());
    const [changes, setChanges] = useState(new Map<number, Change>());
    const todos = useMemo(() => {
        if (!changes.size) return saved;
        return sortTodos(saved.flatMap((todo) => {
            const change = changes.get(todo.id);
            if (change === "delete") return [];
            return change ? [{ ...todo, ...change }] : [todo];
        }));
    }, [saved, changes]);

    async function update(id: number, change: Change) {
        if (pending.current.has(id)) return;
        pending.current.set(id, change);
        setChanges(new Map(pending.current));
        try {
            if (change === "delete") {
                await requestJson("/api/rolodex/todos?id=" + id, "DELETE");
                setTodos((current) => current.filter((todo) => todo.id !== id));
            } else {
                const patch = "dueDate" in change ? { due_date: change.dueDate || null } : change;
                const { todo } = await requestJson<{ todo: Todo }>("/api/rolodex/todos", "PATCH", { id, ...patch });
                setTodos((current) => upsertTodo(current, todo));
            }
        } catch (error) {
            toast.error(errorMessage(error));
        } finally {
            pending.current.delete(id);
            setChanges(new Map(pending.current));
        }
    }

    return { todos, changes, update };
}
