import { NextResponse } from "next/server";
import {
    badRequest,
    readJsonObject,
    requiredString,
    withUser,
} from "@/server/api/route";
import {
    createRolodexList,
    deleteRolodexList,
    listRolodexLists,
    parseListStages,
    uniquePositiveIds,
    updateRolodexList,
} from "@/server/rolodex/lists";
import { requiredRolodexId } from "@/server/rolodex/validation";

function listDetails({ color, emoji, stages }: Record<string, unknown>) {
    if (color != null && typeof color !== "string") badRequest("Invalid color");
    if (emoji != null && typeof emoji !== "string") badRequest("Invalid emoji");
    return { color: color || undefined, emoji, stages: parseListStages(stages) };
}

// GET - Fetch all lists with member counts
export const GET = withUser(async (_req, { supabase, user }) => {
    const lists = await listRolodexLists(supabase, user.id);
    return NextResponse.json({ lists });
});

// POST - Create a new list
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const name = requiredString(body.name, "Name");
    const peopleIds = uniquePositiveIds(body.people_ids);

    const list = await createRolodexList(supabase, user.id, { name, peopleIds, ...listDetails(body) });
    return NextResponse.json({ list });
});

// PATCH - Update a list
export const PATCH = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const id = requiredRolodexId(body.id, "List ID");
    const name = body.name === undefined ? undefined : requiredString(body.name, "Name");
    const { pinned } = body;
    if (pinned !== undefined && typeof pinned !== "boolean") badRequest("Invalid pinned value");

    const list = await updateRolodexList(supabase, user.id, { id, pinned, name, ...listDetails(body) });
    return NextResponse.json({ list });
});

// DELETE - Delete a list
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const listId = requiredRolodexId(searchParams.get("id"), "List ID");

    await deleteRolodexList(supabase, user.id, listId);
    return NextResponse.json({ success: true });
});
