import type { ListStage, RolodexList, StageDraft } from "./types";

export const defaultStages: StageDraft[] = ["Reached Out", "Meeting Scheduled", "Chatted"]
    .map((name) => ({ name, target: null }));

export const notStartedLabel = "Not started";

/** A list becomes a funnel once it has stages. */
export function isFunnel(list: RolodexList | undefined): list is RolodexList {
    return Boolean(list && list.stages.length > 0);
}

export interface StageProgress extends ListStage {
    /** People in this stage right now. */
    current: number;
    /** People who got at least this far, which is what a target counts. */
    reached: number;
}

export function getFunnelProgress(list: RolodexList): StageProgress[] {
    const counts = new Map<number, number>();
    list.member_ids.forEach((id) => {
        const stageId = list.member_stages[id];
        if (stageId) counts.set(stageId, (counts.get(stageId) || 0) + 1);
    });

    let reached = 0;
    return [...list.stages].reverse().map((stage) => {
        const current = counts.get(stage.id) || 0;
        reached += current;
        return { ...stage, current, reached };
    }).reverse();
}

export function withMember(list: RolodexList, peopleId: number): RolodexList {
    if (list.member_ids.includes(peopleId)) return list;
    const member_ids = [...list.member_ids, peopleId];
    return { ...list, member_ids, member_count: member_ids.length };
}

export function withoutMember(list: RolodexList, peopleId: number): RolodexList {
    const member_ids = list.member_ids.filter((id) => id !== peopleId);
    return { ...withStage(list, peopleId, null), member_ids, member_count: member_ids.length };
}

export function withStage(list: RolodexList, peopleId: number, stageId: number | null): RolodexList {
    const member_stages = { ...list.member_stages };
    if (stageId) member_stages[peopleId] = stageId;
    else delete member_stages[peopleId];
    return { ...list, member_stages };
}

export type PersonEntry = { kind: "profile" | "name"; text: string };

// An X or LinkedIn address, or an @handle that isn't part of an email address.
const profilePattern = /(?<![\w./@-])(?:https?:\/\/)?(?:(?:(?:www|mobile)\.)?(?:x|twitter)\.com|(?:[a-z]{2,3}\.)?linkedin\.com\/in)\/[^\s,;]+|(?<![\w./@-])@\w{1,15}(?!\w)/gi;

/** Reads pasted or typed text as people. Profiles can sit anywhere. Names are split by commas or lines. */
export function parsePeople(text: string): PersonEntry[] {
    const entries = text.split(/[,;\n]/).flatMap((part): PersonEntry[] => {
        const profiles = part.match(profilePattern);
        if (profiles) return profiles.map((profile) => ({ kind: "profile", text: profile.replace(/[).\]>]+$/, "") }));
        const name = part.replace(/\s+/g, " ").trim();
        return name ? [{ kind: "name", text: name }] : [];
    });

    const seen = new Set<string>();
    return entries.filter(({ kind, text }) => {
        const key = `${kind}:${(kind === "profile" && getXUsername(text)) || text.toLowerCase()}`;
        return !seen.has(key) && seen.add(key);
    });
}

/** The lowercase username in an @handle or X address, or null for anything else. */
export function getXUsername(profile: string) {
    return profile.match(/^(?:@|(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/@?)(\w{1,15})(?=$|[/?#])/i)?.[1].toLowerCase() || null;
}
