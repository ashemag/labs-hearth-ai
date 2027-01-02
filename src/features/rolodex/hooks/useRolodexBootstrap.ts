"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { loadCurrentUser, type CurrentUser } from "@/features/auth/current-user";
import { loaders, type Resource } from "../collections";
import { createClient } from "@/lib/supabase/client";
import type { Contact, StandaloneCompliment, Todo } from "../types";

const peopleTables = [
    "people", "people_x_profiles", "people_linkedin_profiles", "people_notes", "people_touchpoints",
    "people_websites", "people_compliments", "people_contact_info", "people_calendar_events",
] as const;

// Supersede in-flight reads on refresh. A failed background read must not
// replace a usable list with an empty state or interrupt work in a panel.
function useCollection<T>(resource: Resource, load: (signal: AbortSignal) => Promise<T[]>, userId?: string) {
    const [items, setItems] = useState<T[]>([]);
    const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
    const pending = useRef<AbortController | null>(null);

    const refresh = useCallback(async () => {
        pending.current?.abort();
        const controller = new AbortController();
        pending.current = controller;
        try {
            const data = await load(controller.signal);
            if (controller.signal.aborted) return;
            setItems(data);
            setStatus("ready");
        } catch {
            if (controller.signal.aborted) return;
            setStatus((previous) => previous === "ready" ? previous : "failed");
            toast.error("Couldn’t load " + resource + ". Please try again.", { id: resource });
        } finally {
            if (pending.current === controller) pending.current = null;
        }
    }, [load, resource]);

    const commit = useCallback((change: React.SetStateAction<T[]>) => {
        setItems(change);
        // A snapshot started before this local save may no longer be current.
        if (pending.current && !pending.current.signal.aborted) void refresh();
    }, [refresh]);

    useEffect(() => {
        if (userId) void refresh();
        return () => pending.current?.abort();
    }, [refresh, userId]);

    return { items, setItems: commit, status, refresh };
}

export function useRolodexBootstrap() {
    const [authLoading, setAuthLoading] = useState(true);
    const [user, setUser] = useState<CurrentUser | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        loadCurrentUser(controller.signal)
            .then(({ user }) => { if (!controller.signal.aborted) setUser(user); })
            .catch(() => { /* The page offers retry if loading finishes without a user. */ })
            .finally(() => { if (!controller.signal.aborted) setAuthLoading(false); });
        return () => controller.abort();
    }, []);

    const userId = user?.id;
    const { items: contacts, setItems: setContacts, status, refresh: fetchContacts } = useCollection<Contact>("contacts", loaders.contacts, userId);
    const { items: todos, setItems: setTodos, refresh: fetchTodos } = useCollection<Todo>("todos", loaders.todos, userId);
    const { items: allLocations, setItems: setAllLocations, refresh: fetchLocations } = useCollection<string>("locations", loaders.locations, userId);
    const { items: standaloneCompliments, setItems: setStandaloneCompliments, refresh: fetchCompliments } =
        useCollection<StandaloneCompliment>("compliments", loaders.compliments, userId);

    useEffect(() => {
        if (!userId) return;
        const supabase = createClient();
        const channel = supabase.channel("rolodex-changes");
        const filter = "user_id=eq." + userId;
        let timer: ReturnType<typeof setTimeout>;
        const pending = new Set<() => Promise<void>>();

        // A single import often touches several tables. Coalesce by resource.
        function schedule(...refreshes: Array<() => Promise<void>>) {
            for (const refresh of refreshes) pending.add(refresh);
            clearTimeout(timer);
            timer = setTimeout(() => {
                for (const refresh of pending) void refresh();
                pending.clear();
            }, 250);
        }

        for (const table of peopleTables) {
            channel.on("postgres_changes", { event: "*", schema: "public", table, filter }, () => {
                if (table === "people" || table === "people_x_profiles" || table === "people_linkedin_profiles") {
                    schedule(fetchContacts, fetchLocations);
                } else if (table === "people_compliments") {
                    schedule(fetchContacts, fetchCompliments);
                } else {
                    schedule(fetchContacts);
                }
            });
        }
        channel.on("postgres_changes", { event: "*", schema: "public", table: "rolodex_todos", filter },
            () => schedule(fetchTodos)
        ).subscribe((state) => {
            if (state === "CHANNEL_ERROR") console.warn("Rolodex live updates unavailable.");
        });

        return () => {
            clearTimeout(timer);
            void supabase.removeChannel(channel);
        };
    }, [userId, fetchContacts, fetchLocations, fetchCompliments, fetchTodos]);

    return {
        authLoading, user, loading: status === "loading", loadFailed: status === "failed",
        contacts, setContacts, fetchContacts, todos, setTodos,
        allLocations, setAllLocations, standaloneCompliments, setStandaloneCompliments,
    };
}
