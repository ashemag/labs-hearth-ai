import { NextResponse } from "next/server";
import { ApiError, readJsonObject, withUser } from "@/server/api/route";
import {
    addListMember,
    deleteListMember,
    parseStageMembers,
    setListMemberStage,
} from "@/server/rolodex/list-members";
import { requiredRolodexId } from "@/server/rolodex/validation";

// POST - Add a contact to a list
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const listId = requiredRolodexId(body.list_id, "list_id");
    const peopleId = requiredRolodexId(body.people_id, "people_id");

    try {
        await addListMember(supabase, user.id, { listId, peopleId });
    } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
            return NextResponse.json({ success: true, already_member: true });
        }
        throw error;
    }

    return NextResponse.json({ success: true });
});

// PATCH - Move contacts to a funnel stage, or back to no stage
export const PATCH = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const listId = requiredRolodexId(body.list_id, "list_id");
    const stageId = body.stage_id === null ? null : requiredRolodexId(body.stage_id, "stage_id");

    const updatedIds = await setListMemberStage(supabase, user.id, { listId, stageId, ...parseStageMembers(body) });
    return NextResponse.json({ success: true, updated_ids: updatedIds });
});

// DELETE - Remove a contact from a list
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const listId = requiredRolodexId(searchParams.get("list_id"), "list_id");
    const peopleId = requiredRolodexId(searchParams.get("people_id"), "people_id");

    await deleteListMember(supabase, user.id, { listId, peopleId });
    return NextResponse.json({ success: true });
});
