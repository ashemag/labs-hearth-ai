import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";

type ListMemberRow = {
    people_id: number;
    stage_id: number | null;
};

type ListStageRow = {
    id: number;
    name: string;
    position: number;
    target: number | null;
};

export interface ListStageInput {
    id?: number;
    name: string;
    target: number | null;
}

const maxStages = 12;
const maxTarget = 1_000_000;

type ListRow = {
    id: number;
    name: string;
    color: string;
    emoji: string | null;
    pinned: boolean | null;
    created_at: string;
    rolodex_list_members?: ListMemberRow[] | null;
    rolodex_list_stages?: ListStageRow[] | null;
};

const listColumns = `
    id,
    name,
    color,
    emoji,
    pinned,
    created_at,
    rolodex_list_members (
        people_id,
        stage_id
    ),
    rolodex_list_stages (
        id,
        name,
        position,
        target
    )
`;

function toList(list: ListRow) {
    const members = list.rolodex_list_members || [];

    return {
        id: list.id,
        name: list.name,
        color: list.color,
        emoji: list.emoji || null,
        pinned: list.pinned ?? true,
        created_at: list.created_at,
        member_count: members.length,
        member_ids: members.map((member) => member.people_id),
        stages: [...(list.rolodex_list_stages || [])]
            .sort((a, b) => a.position - b.position)
            .map(({ id, name, target }) => ({ id, name, target })),
        member_stages: Object.fromEntries(
            members.flatMap((member) => (member.stage_id ? [[member.people_id, member.stage_id]] : []))
        ) as Record<number, number>,
    };
}

/** Reads the stages of a funnel from a request. Undefined means the request leaves them alone. */
export function parseListStages(value: unknown): ListStageInput[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || value.length === 0 || value.length > maxStages) {
        badRequest(`A funnel needs between 1 and ${maxStages} stages`);
    }

    const stages = value.map((stage): ListStageInput => {
        const { id, name, target } = (stage && typeof stage === "object" ? stage : {}) as Record<string, unknown>;
        if (typeof name !== "string" || !name.trim()) badRequest("Every stage needs a name");
        if (id !== undefined && !(Number.isInteger(id) && Number(id) > 0)) badRequest("Invalid stage");
        if (target !== undefined && target !== null
            && !(Number.isInteger(target) && Number(target) > 0 && Number(target) <= maxTarget)) {
            badRequest("Targets must be whole numbers above 0");
        }
        return {
            ...(id === undefined ? {} : { id: Number(id) }),
            name: name.trim(),
            target: target ? Number(target) : null,
        };
    });

    const ids = stages.flatMap((stage) => stage.id ?? []);
    if (new Set(ids).size !== ids.length) badRequest("Invalid stage");
    return stages;
}

async function saveListStages(supabase: ServerSupabaseClient, listId: number, stages: ListStageInput[]) {
    const { error } = await supabase.rpc("save_rolodex_list_stages", { p_list_id: listId, p_stages: stages });
    if (!error) return;
    if (error.code === "P0002") {
        throw new ApiError("This funnel changed somewhere else. Reload the page and try again.", 409);
    }
    console.error("Error saving list stages:", error);
    serverError("Failed to save stages");
}

async function getRolodexList(supabase: ServerSupabaseClient, userId: string, listId: number) {
    const { data, error } = await supabase
        .from("rolodex_lists")
        .select(listColumns)
        .eq("id", listId)
        .eq("user_id", userId)
        .maybeSingle();

    if (error) {
        console.error("Error fetching list:", error);
        serverError("Failed to fetch list");
    }
    if (!data) throw new ApiError("List not found", 404);
    return toList(data as ListRow);
}

export function uniquePositiveIds(value: unknown) {
    if (!Array.isArray(value)) {
        return [];
    }

    return Array.from(new Set(
        value
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0)
    ));
}

async function validateOwnedPeopleIds(
    supabase: ServerSupabaseClient,
    userId: string,
    requestedPeopleIds: number[]
) {
    if (requestedPeopleIds.length === 0) {
        return [];
    }

    const { data, error } = await supabase
        .from("people")
        .select("id")
        .eq("user_id", userId)
        .in("id", requestedPeopleIds);

    if (error) {
        console.error("Error validating list members:", error);
        serverError("Failed to validate list members");
    }

    return (data || []).map((person) => person.id);
}

export async function listRolodexLists(supabase: ServerSupabaseClient, userId: string) {
    const { data: lists, error } = await supabase
        .from("rolodex_lists")
        .select(listColumns)
        .eq("user_id", userId)
        .order("name", { ascending: true });

    if (error) {
        console.error("Error fetching lists:", error);
        serverError("Failed to fetch lists");
    }

    return ((lists || []) as ListRow[]).map(toList);
}

export async function createRolodexList(
    supabase: ServerSupabaseClient,
    userId: string,
    input: { name: string; color?: string; emoji?: string | null; peopleIds?: number[]; stages?: ListStageInput[] }
) {
    const memberIds = await validateOwnedPeopleIds(supabase, userId, input.peopleIds || []);

    const { data, error } = await supabase
        .from("rolodex_lists")
        .insert({
            user_id: userId,
            name: input.name,
            color: input.color || "#7BDFF2",
            emoji: input.emoji || null,
        })
        .select("id")
        .single();

    if (error) {
        console.error("Error creating list:", error);
        serverError("Failed to create list");
    }

    if (memberIds.length > 0) {
        const { error: membersError } = await supabase
            .from("rolodex_list_members")
            .insert(memberIds.map((peopleId) => ({
                user_id: userId,
                list_id: data.id,
                people_id: peopleId,
            })));

        if (membersError) {
            console.error("Error adding initial list members:", membersError);
            serverError("Failed to add contacts to list");
        }
    }

    if (input.stages) {
        try {
            await saveListStages(supabase, data.id, input.stages);
        } catch (error) {
            // Without its stages this would be left behind as a plain list.
            await deleteRolodexList(supabase, userId, data.id);
            throw error;
        }
    }

    return getRolodexList(supabase, userId, data.id);
}

export async function updateRolodexList(
    supabase: ServerSupabaseClient,
    userId: string,
    input: {
        id: number;
        pinned?: boolean;
        name?: string;
        color?: string;
        emoji?: string | null;
        stages?: ListStageInput[];
    }
) {
    const updates: Record<string, unknown> = {};

    if (typeof input.pinned === "boolean") updates.pinned = input.pinned;
    if (input.name !== undefined) updates.name = input.name;
    if (input.color !== undefined) updates.color = input.color;
    if (input.emoji !== undefined) updates.emoji = input.emoji || null;

    if (Object.keys(updates).length === 0 && !input.stages) {
        badRequest("No updates provided");
    }

    // Stages go first because they are the part that can be rejected.
    if (input.stages) await saveListStages(supabase, input.id, input.stages);

    if (Object.keys(updates).length > 0) {
        const { error } = await supabase
            .from("rolodex_lists")
            .update(updates)
            .eq("id", input.id)
            .eq("user_id", userId);

        if (error) {
            console.error("Error updating list:", error);
            serverError("Failed to update list");
        }
    }

    return getRolodexList(supabase, userId, input.id);
}

export async function deleteRolodexList(
    supabase: ServerSupabaseClient,
    userId: string,
    listId: number
) {
    const { error } = await supabase
        .from("rolodex_lists")
        .delete()
        .eq("id", listId)
        .eq("user_id", userId);

    if (error) {
        console.error("Error deleting list:", error);
        serverError("Failed to delete list");
    }
}
