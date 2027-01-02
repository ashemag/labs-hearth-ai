import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, requestJson } from "@/lib/request";

/** Load JSON when a section opens. `setData` applies local changes after a save. */
export function useResource<T>(url: string) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const active = useRef<AbortController | null>(null);

    const reload = useCallback(async () => {
        active.current?.abort();
        const controller = new AbortController();
        active.current = controller;
        const { signal } = controller;
        setError(null);
        try {
            const result = await requestJson<T>(url, "GET", undefined, signal);
            if (!signal.aborted) setData(result);
        } catch (err) {
            if (!signal.aborted) setError(errorMessage(err));
        }
    }, [url]);

    useEffect(() => {
        void reload();
        return () => active.current?.abort();
    }, [reload]);

    return { data, setData, error, reload, loading: data === null && !error };
}
