"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";

type Method = "GET" | "POST" | "DELETE";

export default function XSettings() {
    const input = useRef<HTMLInputElement>(null);
    const [hasToken, setHasToken] = useState<boolean | null>(null);
    const [hasInput, setHasInput] = useState(false);
    const [pending, setPending] = useState<Method | null>("GET");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const request = useCallback(async (method: Method, signal?: AbortSignal) => {
        const bearerToken = method === "POST" ? input.current?.value.trim() : undefined;
        if (method === "POST" && !bearerToken) return;

        setPending(method);
        setError("");
        setNotice("");
        try {
            const response = await fetch("/api/user/x-settings", {
                method,
                signal,
                mode: "same-origin",
                redirect: "error",
                cache: "no-store",
                headers: bearerToken ? { "Content-Type": "application/json" } : undefined,
                body: bearerToken ? JSON.stringify({ bearerToken }) : undefined,
            });
            const result = await response.json();
            if (signal?.aborted) return;
            if (!response.ok || typeof result.hasToken !== "boolean") {
                setError(result.error || "Could not access X settings. Please try again.");
                return;
            }

            setHasToken(result.hasToken);
            if (method !== "GET") {
                if (input.current) input.current.value = "";
                setHasInput(false);
                setNotice(method === "DELETE" ? "Token removed." : "Token saved.");
            }
        } catch {
            if (!signal?.aborted) setError("Could not access X settings. Please try again.");
        } finally {
            if (!signal?.aborted) setPending(null);
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        void request("GET", controller.signal);
        return () => controller.abort();
    }, [request]);

    return (
        <section aria-labelledby="x-settings-title" className="max-w-lg">
            <h2 id="x-settings-title" className="text-lg font-medium text-gray-900 dark:text-white">
                X API
            </h2>
            <p className="mt-1 mb-6 text-sm text-gray-500 dark:text-gray-400">
                To look up X profiles, open your app in the{" "}
                <a href="https://developer.x.com/" target="_blank" rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-gray-900 dark:hover:text-white">
                    X Developer Console
                </a>{" "}
                and copy the Bearer Token from Keys and Tokens.
            </p>

            {pending === "GET" && (
                <p role="status" className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Loading X settings…
                </p>
            )}
            {hasToken !== null && (
                <form
                    autoComplete="off"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!pending) void request("POST");
                    }}
                    className="max-w-sm"
                >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="x-bearer-token" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                            Bearer Token
                        </label>
                        {hasToken && (
                            <span className="flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
                                <Check aria-hidden="true" className="h-3.5 w-3.5" /> Configured
                            </span>
                        )}
                    </div>
                    <input
                        ref={input}
                        id="x-bearer-token"
                        type="password"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        disabled={!!pending}
                        aria-describedby="x-token-help"
                        placeholder={hasToken ? "Paste a new token to replace" : "Paste your bearer token"}
                        onChange={(event) => {
                            setHasInput(!!event.target.value.trim());
                            setNotice("");
                            setError("");
                        }}
                        className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-400"
                    />
                    <p id="x-token-help" className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                        Hearth encrypts your token on the server and uses it only for your account.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-5">
                        <button
                            type="submit"
                            disabled={!!pending || !hasInput}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-gray-700 hover:bg-gray-800 disabled:opacity-50 rounded-lg transition-colors"
                        >
                            {pending === "POST" && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                            {pending === "POST" ? "Saving…" : hasToken ? "Replace token" : "Save token"}
                        </button>
                        {hasToken && (
                            <button
                                type="button"
                                disabled={!!pending}
                                onClick={() => {
                                    if (window.confirm("Remove your X token from Hearth? X lookups will stop until you add one.")) {
                                        void request("DELETE");
                                    }
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 disabled:opacity-50 transition-colors"
                            >
                                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                {pending === "DELETE" ? "Removing…" : "Remove"}
                            </button>
                        )}
                    </div>
                </form>
            )}
            {error && (
                <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                    {error}{" "}
                    {hasToken === null && (
                        <button onClick={() => request("GET")} className="underline underline-offset-2">Retry</button>
                    )}
                </p>
            )}
            <p role="status" className="mt-3 text-sm text-gray-600 dark:text-gray-300">{notice}</p>
        </section>
    );
}
