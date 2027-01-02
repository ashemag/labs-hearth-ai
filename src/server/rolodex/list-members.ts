import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { uniquePositiveIds } from "./lists";
import { requiredRolodexId } from "./validation";

type StageMembers = { peopleId: number } | { peopleIds: number[] };

export function parseStageMembers({ people_id, people_ids }: Record<string, unknown>): StageMembers {
    if (people_ids === undefined) return { peopleId: requiredRolodexId(people_id, "people_id") };
    if (people_id !== undefined) badRequest("Provide either people_id or people_ids");
    if (!Array.isArray(people_ids) || people_ids.length < 1 || people_ids.length > 100) {
        badRequest("Choose between 1 and 100 contacts");
    }
    return { peopleIds: uniquePositiveIds(people_ids) };
}

export async function addListMember(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { listId: number; peopleId: number }
) {
    const { error } = await supabase
        .from("rolodex_list_members")
        .insert({
            user_id: userId,
            list_id: input.listId,
            people_id: input.peopleId,
        });

    if (error) {
        if (error.code === "23505") {
            throw new ApiError("Already a member", 409);
        }
        if (error.code === "23503" || error.code === "42501") {
            throw new ApiError("List or contact not found", 404);
        }

        console.error("Error adding to list:", error);
        serverError("Failed to add contact to list");
    }
}

export async function deleteListMember(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { listId: number; peopleId: number }
) {
    const { error } = await supabase
        .from("rolodex_list_members")
        .delete()
        .eq("list_id", input.listId)
        .eq("people_id", input.peopleId)
        .eq("user_id", userId);

    if (error) {
        console.error("Error removing from list:", error);
        serverError("Failed to remove contact from list");
    }
}

/** Moves members in one write and reports which contacts are still in this list. */
export async function setListMemberStage(
    supabase: ServerSupabaseClient,
    userId: string,
    input: StageMembers & { listId: number; stageId: number | null }
) {
    const { data, error } = await supabase
        .from("rolodex_list_members")
        .update({ stage_id: input.stageId })
        .eq("list_id", input.listId)
        .in("people_id", "peopleIds" in input ? input.peopleIds : [input.peopleId])
        .eq("user_id", userId)
        .select("people_id");

    // The stage was removed, or belongs to another list.
    if (error?.code === "23503") throw new ApiError("Stage not found", 404);
    if (error) {
        console.error("Error moving list member:", error);
        serverError("Failed to move contact");
    }
    if ("peopleId" in input && data.length === 0) {
        throw new ApiError("This person is not in the list", 404);
    }
    return data.map((member) => member.people_id as number);
}
