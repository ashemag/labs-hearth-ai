import assert from "node:assert/strict";
import test from "node:test";
import { filterTodos, formatDueDate, upsertTodo } from "@/features/rolodex/todos";
import type { Todo } from "@/features/rolodex/types";
import { parseDueDate, updateTodo } from "@/server/rolodex/todos";
import { database } from "../support/database";

function task(id: number, dueDate: string, completed = false): Todo {
    return { id, contactId: 1, contactName: "Jo", task: "Send notes", createdAt: "2026-01-01", completed, dueDate };
}

test("calendar labels agree with filters through a daylight-saving boundary", () => {
    const now = new Date(2026, 2, 8, 23, 59);
    const tasks = [task(1, "2026-03-07"), task(2, "2026-03-08"), task(3, "2026-03-09"), task(4, "2026-03-07", true)];
    assert.deepEqual(tasks.map((item) => formatDueDate(item.dueDate, now)), ["Overdue", "Today", "Tomorrow", "Overdue"]);
    assert.deepEqual(filterTodos(tasks, null, "today", now), [tasks[1]]);
    assert.deepEqual(filterTodos(tasks, null, "overdue", now), [tasks[0]]);
    assert.deepEqual(filterTodos(tasks, 9, "all", now), []);
});

test("date windows include today and exclude the first day outside the window", () => {
    const now = new Date(2026, 11, 31);
    const tasks = [task(1, ""), task(2, "2027-01-06"), task(3, "2027-01-07"), task(4, "2027-01-14"), task(5, "2027-01-30")];
    assert.deepEqual(filterTodos(tasks, null, "no-date", now), [tasks[0]]);
    assert.deepEqual(filterTodos(tasks, null, "week", now), tasks.slice(1, 2));
    assert.deepEqual(filterTodos(tasks, null, "two-weeks", now), tasks.slice(1, 3));
    assert.deepEqual(filterTodos(tasks, null, "month", now), tasks.slice(1, 4));
});

test("a realtime echo and a create response produce one sorted row", () => {
    const saved = [task(1, "2026-01-01"), task(2, "2026-01-02")];
    assert.deepEqual(upsertTodo(saved, task(1, "")), [saved[1], task(1, "")]);
    assert.equal(saved[0].dueDate, "2026-01-01");
});

test("date patches distinguish absence, clearing and invalid calendar dates", async () => {
    assert.equal(parseDueDate(undefined), undefined);
    assert.equal(parseDueDate(null), null);
    assert.equal(parseDueDate("2028-02-29"), "2028-02-29");
    for (const value of ["2027-02-29", "tomorrow", true, 1, "2025-13-01"]) {
        assert.throws(() => parseDueDate(value), { status: 400 });
    }
    const { client, requests } = database(Response.json({ id: 2, people_id: 1, due_date: null }));
    const saved = await updateTodo(client, "owner", { id: 2, dueDate: parseDueDate(null) });
    assert.equal(saved.dueDate, "");
    assert.equal((await requests[0].json()).due_date, null);
    assert.equal(new URL(requests[0].url).searchParams.get("user_id"), "eq.owner");
});
