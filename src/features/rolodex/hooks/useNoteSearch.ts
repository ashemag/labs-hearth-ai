import { useEffect, useRef, useState } from "react";
import { errorMessage, requestJson } from "@/lib/request";

interface SemanticSearchResult {
    id: number;
    people_id: number;
    note: string;
    similarity: number;
    person: { id: number; name: string; custom_profile_image_url?: string } | null;
}

interface SearchState {
    query: string;
    results: SemanticSearchResult[];
    error?: string;
}

export function useNoteSearch(input: string) {
    const query = input.toLowerCase().startsWith("q:") ? input.slice(2).trim() : "";
    const [state, setState] = useState<SearchState>();
    const cache = useRef(new Map<string, SemanticSearchResult[]>());

    useEffect(() => {
        if (!query) return;
        const key = query.toLowerCase();
        const cached = cache.current.get(key);
        if (cached) {
            setState({ query, results: cached });
            return;
        }

        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const url = "/api/rolodex/notes/search?q=" + encodeURIComponent(query) + "&limit=10&threshold=0.3";
                const { results } = await requestJson<{ results: SemanticSearchResult[] }>(url, "GET", undefined, controller.signal);
                if (controller.signal.aborted) return;
                cache.current.set(key, results);
                setState({ query, results });
            } catch (error) {
                if (!controller.signal.aborted) setState({ query, results: [], error: errorMessage(error) });
            }
        }, 180);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query]);

    // Never let Enter select an earlier query's results during the debounce.
    const current = state?.query === query ? state : undefined;
    return { results: current?.results ?? [], loading: !!query && !current, error: current?.error };
}
