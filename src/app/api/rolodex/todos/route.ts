import { requiredRolodexId } from "@/server/rolodex/validation";
import { NextResponse } from "next/server";
import {
    badRequest,
    readJsonObject,
    requiredString,
    withUser,
} from "@/server/api/route";
import { parseDueDate, createTodo, deleteTodo, listTodos, updateTodo } from "@/server/rolodex/todos";

// GET - Fetch all todos with contact names
export const GET = withUser(async (_req, { supabase, user }) => {
    const todos = await listTodos(supabase, user.id);
    return NextResponse.json({ todos });
});

// POST - Create a new todo
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const peopleId = requiredRolodexId(body.people_id, "people_id");
    const task = requiredString(body.task, "task");
    const dueDate = parseDueDate(body.due_date);

    const todo = await createTodo(supabase, user.id, { peopleId, task, dueDate });
    return NextResponse.json({ todo });
});

// PATCH - Update a todo
export const PATCH = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const id = requiredRolodexId(body.id, "Todo ID");
    const task = body.task === undefined ? undefined : requiredString(body.task, "task");
    const dueDate = parseDueDate(body.due_date);
    const completed = body.completed;
    if (completed !== undefined && typeof completed !== "boolean") badRequest("Invalid completed value");
    if (task === undefined && dueDate === undefined && completed === undefined) badRequest("No updates provided");

    const todo = await updateTodo(supabase, user.id, { id, completed, task, dueDate });
    return NextResponse.json({ todo });
});

// DELETE - Remove a todo
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const todoId = requiredRolodexId(searchParams.get("id"), "Todo ID");

    await deleteTodo(supabase, user.id, todoId);
    return NextResponse.json({ success: true });
});
