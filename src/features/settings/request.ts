/** Fetch JSON from Hearth, throwing the server's message when a request fails. */
export async function requestJson<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
    const isForm = body instanceof FormData;
    const response = await fetch(url, {
        method,
        credentials: "include",
        cache: "no-store",
        headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
        body: isForm ? body : body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Something went wrong. Please try again.");
    return data as T;
}

export function errorMessage(error: unknown) {
    // fetch reports a dropped connection as a TypeError with browser-specific wording.
    if (error instanceof TypeError || !(error instanceof Error)) return "Could not reach Hearth. Please try again.";
    return error.message;
}
