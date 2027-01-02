import { ApiError } from "@/server/api/route";
import { requireXToken } from "@/server/user/x-settings";

const profileHost = /^(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x|twitter)\.com\//i;

export function isXHandle(input: string) {
    return input.trim().startsWith("@") || profileHost.test(input.trim());
}

export function extractXUsername(input: string): string | null {
    const value = input.trim();
    const isUrl = profileHost.test(value);
    const username = (isUrl ? value.replace(profileHost, "").split(/[/?#]/)[0] : value)
        .replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(username)) return null;
    if (isUrl && ["home", "explore", "search", "notifications", "messages", "settings", "i", "intent"].includes(username)) {
        return null;
    }
    return username;
}

export async function fetchXJson<T>(userId: string, path: string, params: Record<string, string>): Promise<T> {
    const token = await requireXToken(userId);
    const url = new URL(`https://api.x.com/2${path}`);
    url.search = new URLSearchParams(params).toString();

    try {
        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(10000),
        });
        if (response.status === 401) {
            throw new ApiError("X rejected your token. Replace it in Settings → X API.", 422);
        }
        if (response.status === 403) {
            throw new ApiError("Your X app does not have access to this lookup. Check its permissions.", 403);
        }
        if (response.status === 402) throw new ApiError("Check the API credits for your X app.", 422);
        if (response.status === 404) throw new ApiError("X profile not found.", 404);
        if (response.status === 429) throw new ApiError("X rate limit reached. Try again later.", 429);
        if (response.ok) return await response.json();
    } catch (error) {
        // Do not forward provider bodies, request headers or transport errors.
        if (error instanceof ApiError) throw error;
    }
    throw new ApiError("Could not reach X. Please try again.", 502);
}

interface XUser {
    id: string;
    username: string;
    name: string;
    description?: string;
    location?: string;
    url?: string;
    profile_image_url?: string;
    public_metrics?: { followers_count: number; following_count: number };
    verified?: boolean;
}

export async function fetchXProfile(userId: string, username: string) {
    const result = await fetchXJson<{ data?: XUser }>(userId, `/users/by/username/${encodeURIComponent(username)}`, {
        "user.fields": "description,location,profile_image_url,public_metrics,url,verified",
    });
    const profile = result?.data;
    if (!profile?.id || profile.username?.toLowerCase() !== username.toLowerCase()) {
        throw new ApiError("X profile not found.", 404);
    }
    return profile;
}
