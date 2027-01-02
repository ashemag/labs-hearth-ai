import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { decrypt } from "@/lib/crypto";
import { saveUserAiSettings } from "@/server/user/ai-settings";

process.env.ENCRYPTION_KEY = "ab".repeat(32);

test("a provider change requires a new key and writes both in one request", async () => {
    const writes: { provider: string; user_id: string; api_key_encrypted: string }[] = [];
    const client = createClient("https://supabase.invalid", "test", {
        global: {
            fetch: async (input, init) => {
                const request = new Request(input, init);
                const url = new URL(request.url);
                assert.equal(url.pathname, "/rest/v1/user_ai_settings");
                if (request.method === "POST") {
                    writes.push(await request.json());
                    return new Response(null, { status: 201 });
                }
                assert.equal(request.method, "GET");
                assert.equal(url.searchParams.get("api_key_encrypted"), "not.is.null");
                assert.equal(url.searchParams.get("select"), "provider");
                return Response.json(url.searchParams.get("user_id") === "eq.alice" ? [{ provider: "anthropic" }] : []);
            },
        },
    });

    await saveUserAiSettings(client, "alice", { provider: "anthropic" });
    await assert.rejects(saveUserAiSettings(client, "bob", { provider: "anthropic" }), { status: 400 });
    for (const apiKey of [undefined, null, "", "   ", "sk-foo\nbar", 5]) {
        await assert.rejects(saveUserAiSettings(client, "alice", { provider: "openai", apiKey }), { status: 400 });
    }
    assert.equal(writes.length, 0);

    await saveUserAiSettings(client, "alice", { provider: "openai", apiKey: "  synthetic-api-key  " });
    assert.equal(writes.length, 1);
    const [write] = writes;
    assert.equal(write.provider, "openai");
    assert.equal(write.user_id, "alice");
    assert.equal(decrypt(write.api_key_encrypted), "synthetic-api-key");
});
