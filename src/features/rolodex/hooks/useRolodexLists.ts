"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, requestJson } from "@/lib/request";
import { createClient } from "@/lib/supabase/client";
import type { CurrentUser } from "@/features/auth/current-user";
import { isFunnel, withMember, withoutMember } from "../funnel";
import { applyStageMove, resolveActiveList, upsertList, type StageMove } from "../lists";
import type { ActiveList } from "../grouping";
import type { ListUpdates, RolodexList } from "../types";

const listsUrl = "/api/rolodex/lists";
const membersUrl = `${listsUrl}/members`;

export function useRolodexLists(user: CurrentUser | null) {
    const [savedLists, setSavedLists] = useState<RolodexList[]>([]);
    const [pendingMoves, setPendingMoves] = useState<StageMove[]>([]);
    const lists = useMemo(() => pendingMoves.reduce(applyStageMove, savedLists), [pendingMoves, savedLists]);
    const [loaded, setLoaded] = useState(false);
    const [chosenList, setActiveList] = useState<ActiveList | null>(null);
    const [changedDefault, setDefault] = useState<number | null>();
    const [hiddenListIds, setHiddenListIds] = useState(new Set<number>());
    const userId = user?.id;
    const initialDefault = user?.defaultListId ?? null;
    // Changing the default affects the next visit, without switching the current view.
    const activeList = resolveActiveList(lists, chosenList ?? initialDefault);
    const defaultListId = changedDefault === undefined ? initialDefault : changedDefault;
    const openList = lists.find((list) => list.id === activeList);
    const funnel = isFunnel(openList) ? openList : undefined;

    const pendingRead = useRef<AbortController | null>(null);
    const refreshLists = useCallback(async () => {
        pendingRead.current?.abort();
        const controller = new AbortController();
        pendingRead.current = controller;
        try {
            const data = await requestJson<{ lists: RolodexList[] }>(listsUrl, "GET", undefined, controller.signal);
            if (!controller.signal.aborted) setSavedLists(data.lists);
        } catch {
            if (!controller.signal.aborted) toast.error("Couldn’t load lists. Please refresh the page.");
        } finally {
            if (!controller.signal.aborted) {
                pendingRead.current = null;
                setLoaded(true);
            }
        }
    }, []);

    useEffect(() => {
        if (!userId) return;
        void refreshLists();
        const supabase = createClient();
        let timer: ReturnType<typeof setTimeout>;
        // A bulk stage update produces one notification per person.
        const scheduleRefresh = () => {
            clearTimeout(timer);
            timer = setTimeout(refreshLists, 250);
        };
        const filter = `user_id=eq.${userId}`;
        const channel = supabase.channel("rolodex-lists-changes")
            .on("postgres_changes", { event: "*", schema: "public", table: "rolodex_lists", filter }, scheduleRefresh)
            .on("postgres_changes", { event: "*", schema: "public", table: "rolodex_list_members", filter }, scheduleRefresh)
            .subscribe();

        return () => {
            pendingRead.current?.abort();
            clearTimeout(timer);
            void supabase.removeChannel(channel);
        };
    }, [userId, refreshLists]);

    // A read started before this write may contain stale data for this list.
    const commit = useCallback((update: (prev: RolodexList[]) => RolodexList[]) => {
        setSavedLists(update);
        if (pendingRead.current) void refreshLists();
    }, [refreshLists]);

    const createList = useCallback(async (input: ListUpdates & { people_ids?: number[] }) => {
        const { list } = await requestJson<{ list: RolodexList }>(listsUrl, "POST", input);
        commit((prev) => upsertList(prev, list));
        setActiveList(list.id);
        return list;
    }, [commit]);

    const updateList = async (id: number, updates: ListUpdates) => {
        const { list } = await requestJson<{ list: RolodexList }>(listsUrl, "PATCH", { id, ...updates });
        commit((prev) => upsertList(prev, list));
    };

    const deleteList = async (id: number) => {
        await requestJson(`${listsUrl}?id=${id}`, "DELETE");
        commit((prev) => prev.filter((list) => list.id !== id));
    };

    const pendingPins = useRef(new Set<number>());
    const togglePin = async ({ id, name, pinned }: RolodexList) => {
        if (pendingPins.current.has(id)) return;
        pendingPins.current.add(id);
        const setPinned = (value: boolean) =>
            commit((prev) => prev.map((list) => list.id === id ? { ...list, pinned: value } : list));
        const leavesList = pinned && activeList === id;
        setPinned(!pinned);
        if (leavesList) setActiveList("curated");
        try {
            await requestJson(listsUrl, "PATCH", { id, pinned: !pinned });
            setPinned(!pinned);
        } catch {
            setPinned(pinned);
            if (leavesList) setActiveList((current) => current === "curated" ? id : current);
            toast.error(`Couldn’t ${pinned ? "unpin" : "pin"} “${name}”`);
        } finally {
            pendingPins.current.delete(id);
        }
    };

    const savingDefault = useRef(false);
    const toggleDefault = async ({ id, name }: RolodexList) => {
        if (savingDefault.current) return;
        savingDefault.current = true;
        const next = defaultListId === id ? null : id;
        setDefault(next);
        try {
            await requestJson("/api/user/default-list", "PUT", { list_id: next });
            toast(next ? `Hearth now opens on “${name}”` : "Hearth now opens on Curated");
        } catch {
            setDefault(defaultListId);
            toast.error("Couldn’t change the default view. Please try again.");
        } finally {
            savingDefault.current = false;
        }
    };

    const addMember = async (listId: number, peopleId: number) => {
        await requestJson(membersUrl, "POST", { list_id: listId, people_id: peopleId });
        commit((prev) => prev.map((list) => list.id === listId ? withMember(list, peopleId) : list));
    };

    const removeMember = async (listId: number, peopleId: number) => {
        await requestJson(`${membersUrl}?list_id=${listId}&people_id=${peopleId}`, "DELETE");
        commit((prev) => prev.map((list) => list.id === listId ? withoutMember(list, peopleId) : list));
    };

    const changeMembership = async (listId: number, ids: number[], action: "add" | "remove") => {
        const change = action === "add" ? addMember : removeMember;
        try {
            // Keep large multi-selections from starting hundreds of requests at once.
            for (let i = 0; i < ids.length; i += 5) {
                await Promise.all(ids.slice(i, i + 5).map((id) => change(listId, id)));
            }
        } catch (error) {
            toast.error(errorMessage(error));
            void refreshLists();
        }
    };

    // Save moves in order. Pending moves stay visible across realtime refreshes,
    // and dropping a failed move leaves later edits to the same person intact.
    const queue = useRef(Promise.resolve());
    const changeStage = useCallback((ids: number[], stageId: number | null) => {
        if (!funnel) return;
        const members = new Set(funnel.member_ids);
        const moving = ids.filter((id) => members.has(id) && (funnel.member_stages[id] ?? null) !== stageId);
        if (!moving.length) return;
        const move = { listId: funnel.id, ids: moving, stageId };
        setPendingMoves((prev) => [...prev, move]);
        queue.current = queue.current.then(async () => {
            try {
                for (let i = 0; i < moving.length; i += 100) {
                    const batch = moving.slice(i, i + 100);
                    const { updated_ids } = await requestJson<{ updated_ids: number[] }>(membersUrl, "PATCH", {
                        list_id: move.listId, people_ids: batch, stage_id: stageId,
                    });
                    commit((prev) => applyStageMove(prev, { ...move, ids: updated_ids }));
                    if (updated_ids.length !== batch.length) throw new Error("List membership changed");
                }
            } catch {
                toast.error("Couldn’t save every stage change. Please try again.");
                void refreshLists();
            } finally {
                setPendingMoves((prev) => prev.filter((item) => item !== move));
            }
        });
    }, [commit, funnel, refreshLists]);

    return {
        lists, activeList, setActiveList, defaultListId, hiddenListIds, setHiddenListIds,
        funnel, createList, updateList, deleteList, togglePin, toggleDefault,
        addMember, changeMembership, changeStage, refreshLists,
        loadingLists: !!initialDefault && !loaded,
    };
}
