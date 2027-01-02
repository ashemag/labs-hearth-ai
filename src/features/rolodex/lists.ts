import type { ActiveList } from "./grouping";
import type { RolodexList } from "./types";

export function resolveActiveList(lists: RolodexList[], choice: ActiveList | null): ActiveList {
    if (choice === "all" || choice === "curated") return choice;
    return lists.find((list) => list.id === choice)?.id ?? "curated";
}

// A live update can arrive before the POST or PATCH response.
export function upsertList(lists: RolodexList[], saved: RolodexList) {
    return [...lists.filter((list) => list.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name));
}

export interface StageMove {
    listId: number;
    ids: number[];
    stageId: number | null;
}

export function applyStageMove(lists: RolodexList[], { listId, ids, stageId }: StageMove): RolodexList[] {
    return lists.map((list) => {
        if (list.id !== listId) return list;
        if (stageId !== null && !list.stages.some((stage) => stage.id === stageId)) return list;
        const members = new Set(list.member_ids);
        const member_stages = { ...list.member_stages };
        for (const id of ids) {
            if (!members.has(id)) continue;
            if (stageId === null) delete member_stages[id];
            else member_stages[id] = stageId;
        }
        return { ...list, member_stages };
    });
}
