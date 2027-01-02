import assert from "node:assert/strict";
import test from "node:test";
import { getTopXInteractions, rankInteractions } from "@/server/rolodex/x-interactions";

test("discovery rejects search operators in handles before making any requests", async () => {
    await assert.rejects(getTopXInteractions("user", "person OR from:other"), { status: 400 });
});

test("discovery counts each person once per post and ignores self and reposted mentions", () => {
    const interactions = rankInteractions("me", {
        data: [
            {
                in_reply_to_user_id: "1",
                entities: { mentions: [{ username: "Alex" }, { username: "ME" }, { username: "Pat" }] },
            },
            { referenced_tweets: [{ id: "post", type: "quoted" }] },
            {
                referenced_tweets: [{ id: "post", type: "retweeted" }],
                entities: { mentions: [{ username: "Other" }] },
            },
        ],
        includes: {
            users: [{ id: "1", username: "alex" }],
            tweets: [{ id: "post", author_id: "1" }],
        },
    });
    assert.deepEqual(interactions, [
        {
            username: "alex", profileUrl: "https://x.com/alex", count: 3,
            types: { mentions: 0, replies: 1, quotes: 1, retweets: 1 },
        },
        {
            username: "Pat", profileUrl: "https://x.com/Pat", count: 1,
            types: { mentions: 1, replies: 0, quotes: 0, retweets: 0 },
        },
    ]);
    assert.deepEqual(rankInteractions("me", { meta: { result_count: 0 } }), []);
});
