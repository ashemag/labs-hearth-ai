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
const memberLookupBatchSize = 250;
const staleMembersMessage = "Some contacts are no longer available. Reload the page and try again.";

// Lists, members, and stages all use PostgreSQL SERIAL keys.
export function isRolodexId(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function requiredRolodexId(value: unknown, name: string) {
    const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
    if (!isRolodexId(id)) badRequest(`Invalid ${name}`);
    return id;
}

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
        if (id !== undefined && !isRolodexId(id)) badRequest("Invalid stage");
        if (target !== undefined && target !== null
            && !(Number.isInteger(target) && Number(target) > 0 && Number(target) <= maxTarget)) {
            badRequest("Targets must be whole numbers above 0");
        }
        return {
            ...(id === undefined ? {} : { id }),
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
    if (value === undefined) return [];
    if (!Array.isArray(value)) badRequest("people_ids must be an array");
    return Array.from(new Set(value.map((id) => requiredRolodexId(id, "contact ID"))));
}

async function validateOwnedPeopleIds(
    supabase: ServerSupabaseClient,
    userId: string,
    requestedPeopleIds: number[]
) {
    // Keep each PostgREST URL short and avoid silently truncating search results
    // at the database's per-query row limit.
    for (let start = 0; start < requestedPeopleIds.length; start += memberLookupBatchSize) {
        const batch = requestedPeopleIds.slice(start, start + memberLookupBatchSize);
        const { data, error } = await supabase
            .from("people")
            .select("id")
            .eq("user_id", userId)
            .in("id", batch);

        if (error) {
            console.error("Error validating list members:", error);
            serverError("Failed to validate list members");
        }
        if (data.length !== batch.length) {
            throw new ApiError(staleMembersMessage, 409);
        }
    }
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
    if (input.stages?.some((stage) => stage.id !== undefined)) {
        badRequest("New stages cannot have existing IDs");
    }
    const memberIds = input.peopleIds ?? [];
    await validateOwnedPeopleIds(supabase, userId, memberIds);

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

    try {
        if (memberIds.length > 0) {
            const { error: membersError } = await supabase
                .from("rolodex_list_members")
                .insert(memberIds.map((peopleId) => ({
                    user_id: userId,
                    list_id: data.id,
                    people_id: peopleId,
                })));

            if (membersError) {
                // A contact may have been removed after the ownership check.
                if (membersError.code === "23503" || membersError.code === "42501") {
                    throw new ApiError(staleMembersMessage, 409);
                }
                console.error("Error adding initial list members:", membersError);
                serverError("Failed to add contacts to list");
            }
        }

        if (input.stages) await saveListStages(supabase, data.id, input.stages);
    } catch (setupError) {
        // Members and stages cascade on delete. Preserve the original failure
        // if cleanup also fails (e.g. during a database outage).
        await deleteRolodexList(supabase, userId, data.id).catch(() => {
            console.error("Could not clean up incomplete list", data.id);
        });
        throw setupError;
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
