import assert from "node:assert/strict";
import test from "node:test";
import { encrypt } from "@/lib/crypto";
import { refreshContactSummary } from "@/server/rolodex/ai/generate-summary";
import { database, person } from "../support/database";

process.env.ENCRYPTION_KEY = "ab".repeat(32);
delete process.env.OPENAI_API_KEY;
const settings = { provider: "openai", api_key_encrypted: encrypt("test-key") };
const messages = ["Newest", "Middle", "Oldest"].map(label => ({
    is_from_me: false, message_text: label + " message about lunch",
}));
const note = { id: 30, note: "Lunch planned.", created_at: "2026-03-01", source_type: "auto_summary" };
const summary = () => Response.json({ choices: [{ message: { content: note.note } }] });
const failed = { skipped: true, reason: "generation_failed" };

function fixture(...writes: Response[]) {
    return database(Response.json([person]), Response.json([settings]), Response.json([]), Response.json(messages), ...writes);
}

test("summary generation stops for an unowned contact or an existing recent summary", async () => {
    const missing = database(Response.json([]));
    await assert.rejects(refreshContactSummary(missing.client, "alice", person.id), { status: 404 });
    assert.equal(missing.requests.length, 1);

    const { client, requests } = database(Response.json([person]), Response.json([settings]), Response.json([note]));
    assert.deepEqual(await refreshContactSummary(client, "alice", person.id), { skipped: true, reason: "recent_summary_exists" });
    assert.equal(requests.length, 3);
});

test("provider failures remain private and leave the previous summary untouched", async t => {
    const provider = t.mock.method(globalThis, "fetch", async () =>
        Response.json({ error: { message: "private message and key" } }, { status: 500 }));
    const { client, requests } = fixture();
    assert.deepEqual(await refreshContactSummary(client, "alice", person.id), failed);
    assert.equal(provider.mock.callCount(), 1);
    assert.ok(requests.every(request => request.method === "GET"));
});

test("an unsuccessful save never deletes the previous summary", async t => {
    t.mock.method(globalThis, "fetch", async () => summary());
    const { client, requests } = fixture(Response.json({ message: "write failed" }, { status: 400 }));
    assert.deepEqual(await refreshContactSummary(client, "alice", person.id), failed);
    assert.deepEqual(requests.slice(4).map(request => request.method), ["POST"]);
});

test("a failed embedding still saves the summary before pruning only older matching rows", async t => {
    process.env.OPENAI_API_KEY = "test-embedding-key";
    t.after(() => { delete process.env.OPENAI_API_KEY; });
    const calls: Request[] = [];
    t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
        const request = new Request(input, init);
        calls.push(request);
        return request.url.endsWith("/embeddings") ? Response.json({}, { status: 401 }) : summary();
    });
    const { client, requests } = fixture(Response.json(note), new Response(null, { status: 204 }));
    assert.deepEqual(await refreshContactSummary(client, "alice", person.id), { generated: true, note });
    assert.match((await calls[0].json()).messages[1].content, /Oldest.*Middle.*Newest/s);
    assert.equal(calls[0].redirect, "error");
    assert.match(calls[1].url, /\/embeddings$/);
    assert.deepEqual(requests.slice(4).map(request => request.method), ["POST", "DELETE"]);
    assert.equal((await requests[4].json()).embedding, null);
    const filters = new URL(requests[5].url).searchParams;
    assert.equal(filters.get("user_id"), "eq.alice");
    assert.equal(filters.get("people_id"), "eq.21");
    assert.equal(filters.get("source_type"), "eq.auto_summary");
    assert.equal(filters.get("id"), "lt.30");
});
