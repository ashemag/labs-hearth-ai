import type { DiscoveryInteraction, DiscoveryResult } from "@/features/rolodex/types";
import { extractXUsername, fetchXJson } from "@/lib/x";
import { ApiError, badRequest } from "@/server/api/route";

interface RecentSearch {
    data?: {
        in_reply_to_user_id?: string;
        referenced_tweets?: { id: string; type: "quoted" | "retweeted" | "replied_to" }[];
        entities?: { mentions?: { username: string }[] };
    }[];
    includes?: {
        users?: { id: string; username: string }[];
        tweets?: { id: string; author_id: string }[];
    };
    meta?: { result_count: number };
}

export function rankInteractions(username: string, { data, includes }: RecentSearch) {
    const users = new Map(includes?.users?.map(user => [user.id, user.username]));
    const authors = new Map(includes?.tweets?.map(post => [post.id, users.get(post.author_id)]));
    const totals = new Map<string, DiscoveryInteraction>();

    for (const post of data ?? []) {
        // A reply can also contain a mention of its recipient. Count each person once per post.
        const seen = new Set([username.toLowerCase()]);
        const record = (handle: string | undefined, type: keyof DiscoveryInteraction["types"]) => {
            if (!handle || !/^[a-zA-Z0-9_]{1,15}$/.test(handle)) return;
            const key = handle.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            const entry = totals.get(key) ?? {
                username: handle,
                profileUrl: `https://x.com/${handle}`,
                count: 0,
                types: { mentions: 0, replies: 0, quotes: 0, retweets: 0 },
            };
            entry.count++;
            entry.types[type]++;
            totals.set(key, entry);
        };

        if (post.in_reply_to_user_id) record(users.get(post.in_reply_to_user_id), "replies");
        for (const ref of post.referenced_tweets ?? []) {
            const type = ref.type === "quoted" ? "quotes" : ref.type === "retweeted" ? "retweets" : "replies";
            record(authors.get(ref.id), type);
        }
        // Mentions in a repost were written by the original author.
        if (!post.referenced_tweets?.some(ref => ref.type === "retweeted")) {
            for (const mention of post.entities?.mentions ?? []) record(mention.username, "mentions");
        }
    }
    return Array.from(totals.values()).sort((a, b) => b.count - a.count).slice(0, 20);
}

export async function getTopXInteractions(userId: string, handle: string): Promise<DiscoveryResult> {
    const username = extractXUsername(handle);
    if (!username) badRequest("Invalid X username");

    // Recent search covers seven days by default. Limit each search to one page.
    const end = Date.now();
    const result = await fetchXJson<RecentSearch>(userId, "/tweets/search/recent", {
        query: `from:${username}`,
        max_results: "100",
        sort_order: "recency",
        "tweet.fields": "entities,author_id,in_reply_to_user_id,referenced_tweets",
        expansions: "in_reply_to_user_id,referenced_tweets.id,referenced_tweets.id.author_id",
    });
    if (!Array.isArray(result?.data) && result?.meta?.result_count !== 0) {
        throw new ApiError("Could not load recent X posts. Please try again.", 502);
    }

    return {
        username,
        tweetCount: result.data?.length ?? 0,
        timeRange: { start: new Date(end - 7 * 86400000).toISOString(), end: new Date(end).toISOString() },
        topInteractions: rankInteractions(username, result),
    };
}
