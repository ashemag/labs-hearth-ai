import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, requestJson } from "../request";

/** Load JSON when a section opens. `setData` applies local changes after a save. */
export function useResource<T>(url: string) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const latest = useRef(0);

    const reload = useCallback(async () => {
        const id = ++latest.current;
        setError(null);
        try {
            const result = await requestJson<T>(url);
            if (id === latest.current) setData(result);
        } catch (err) {
            if (id === latest.current) setError(errorMessage(err));
        }
    }, [url]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return { data, setData, error, reload, loading: !data && !error };
}
