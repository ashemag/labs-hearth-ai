export class RequestError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = "RequestError";
    }
}

/** Fetch JSON from Hearth, throwing the server's message when a request fails. */
export async function requestJson<T = unknown>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
    const isForm = body instanceof FormData;
    const response = await fetch(url, {
        method,
        signal,
        credentials: "include",
        cache: "no-store",
        headers: body !== undefined && !isForm ? { "Content-Type": "application/json" } : undefined,
        body: isForm ? body : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const message = typeof data?.error === "string" && data.error.trim();
        throw new RequestError(message || "Something went wrong. Please try again.", response.status);
    }
    if (data === null) throw new Error("Hearth sent an unexpected response. Please try again.");
    return data as T;
}

export function errorMessage(error: unknown) {
    // fetch reports a dropped connection as a TypeError with browser-specific wording.
    if (error instanceof TypeError || !(error instanceof Error)) return "Could not reach Hearth. Please try again.";
    return error.message;
}
