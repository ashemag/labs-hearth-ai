import type { Todo } from "./types";

export const dateFilters = [
    { value: "all", label: "All" },
    { value: "overdue", label: "Overdue" },
    { value: "today", label: "Today" },
    { value: "week", label: "Week" },
    { value: "two-weeks", label: "2 weeks" },
    { value: "month", label: "Month" },
    { value: "no-date", label: "No date" },
] as const;

export type DueDateFilter = typeof dateFilters[number]["value"];

// A due date is a local calendar day, not a UTC timestamp. ISO date strings
// sort chronologically and avoid a 24-hour offset on daylight saving changes.
function localDay(today: Date, offset = 0) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const pad = (n: number) => String(n).padStart(2, "0");
    return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

export function formatDueDate(date: string, now = new Date()) {
    if (!date) return "Add date";
    const today = localDay(now);
    if (date === today) return "Today";
    if (date === localDay(now, 1)) return "Tomorrow";
    if (date < today) return "Overdue";
    const [year, month, day] = date.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function filterTodos(todos: Todo[], contactId: number | null, filter: DueDateFilter, now = new Date()) {
    const today = localDay(now);
    const days = { today: 1, week: 7, "two-weeks": 14, month: 30 };
    const end = filter === "all" || filter === "overdue" || filter === "no-date" ? "" : localDay(now, days[filter]);
    return todos.filter(({ contactId: id, dueDate, completed }) => {
        if (contactId !== null && contactId !== id) return false;
        if (filter === "all") return true;
        if (filter === "no-date") return !dueDate;
        if (!dueDate) return false;
        if (filter === "overdue") return !completed && dueDate < today;
        return dueDate >= today && dueDate < end;
    });
}

export function sortTodos(todos: Todo[]) {
    return [...todos].sort((a, b) => {
        if (a.dueDate === b.dueDate) return b.createdAt.localeCompare(a.createdAt);
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
    });
}

export function upsertTodo(todos: Todo[], todo: Todo) {
    return sortTodos([...todos.filter((item) => item.id !== todo.id), todo]);
}
