import assert from "node:assert/strict";
import test from "node:test";
import { encrypt } from "@/lib/crypto";
import { syncGoogleCalendarAccount } from "@/server/google-calendar/sync";
import { POST } from "@/server/google-calendar/webhook";
import { database } from "../support/database";

process.env.ENCRYPTION_KEY = "ab".repeat(32);
const account = {
    id: 7, user_id: "owner", google_email: "me@example.com", sync_cursor: "before",
    access_token_encrypted: encrypt("token"), token_expiry: "2100-01-01",
};
const cancelled = { id: "removed", status: "cancelled" };
const meeting = {
    id: "meeting", start: { date: "2020-01-01" },
    attendees: [{ email: "Sam@example.com" }, { email: "alias@example.com" }, { email: "me@example.com" }],
};
const ok = () => new Response(null, { status: 204 });
const failed = () => Response.json({ message: "private" }, { status: 400 });
const reads = () => [
    Response.json(account),
    Response.json([{ linked_emails: ["Alias@example.com"] }]),
    Response.json([{ id: 3, people_contact_info: [{ type: "email", value: "sam@example.com" }] }]),
];
const query = (r: Request) => new URL(r.url).searchParams;

test("incremental sync pages safely, deletes cancellations and limits contact updates to the owner", async (t) => {
    const urls: URL[] = [];
    t.mock.method(globalThis, "fetch", async (input: string) => {
        urls.push(new URL(input));
        return Response.json(urls.length === 1
            ? { items: [cancelled], nextPageToken: "page+1&2" }
            : { items: [meeting], nextSyncToken: "after" });
    });
    const { client, requests } = database(...reads(), ok(), ok(), ok(), ok());
    const result = await syncGoogleCalendarAccount(client, "owner", { accountId: 7 });
    assert.deepEqual(result, { success: true, eventsProcessed: 2, eventsSynced: 1, eventsLinked: 1 });
    for (const url of urls) assert.equal(url.searchParams.get("syncToken"), "before");
    for (const field of ["timeMin", "timeMax", "orderBy"]) assert.ok(!urls[0].searchParams.has(field));
    assert.equal(urls[1].searchParams.get("pageToken"), "page+1&2");
    const [remove, insert, touch, advance] = requests.slice(3);
    assert.equal(remove.method, "DELETE");
    assert.equal(query(remove).get("google_oauth_id"), "eq.7");
    assert.equal(query(remove).get("event_id"), "eq.removed");
    for (const write of [remove, touch, advance]) assert.equal(query(write).get("user_id"), "eq.owner");
    const row = await insert.json();
    assert.equal(row.user_id, "owner");
    assert.equal(row.people_id, 3);
    assert.equal(query(advance).get("sync_cursor"), "eq.before");
    assert.equal((await advance.json()).sync_cursor, "after");
});

test("failed deletions, upserts and touchpoints leave the cursor replayable", async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ items: [cancelled, meeting], nextSyncToken: "after" }));
    for (let i = 0; i < 3; i++) {
        const { client, requests } = database(...reads(), ...Array.from({ length: i }, ok), failed());
        await assert.rejects(syncGoogleCalendarAccount(client, "owner", { accountId: 7 }), { status: 500 });
        assert.equal(requests.length, 4 + i);
        assert.ok(!requests.slice(3).some((r) => r.url.includes("user_google_oauth")));
    }
});

test("expired cursors reset only that account and preserve the retry contract", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 410 }));
    const { client, requests } = database(...reads(), ok());
    await assert.rejects(syncGoogleCalendarAccount(client, "owner", { accountId: 7 }), { status: 409 });
    assert.equal(query(requests[3]).get("user_id"), "eq.owner");
    assert.equal(query(requests[3]).get("sync_cursor"), "eq.before");
    assert.deepEqual(await requests[3].json(), { sync_cursor: null });
});

test("Google verification needs no credentials, notifications use the matched watch owner and account", async (t) => {
    const request = (state: string) => new Request("https://app.invalid", {
        headers: { "X-Goog-Channel-ID": "channel", "X-Goog-Resource-ID": "resource", "X-Goog-Resource-State": state },
    });
    assert.equal((await POST(request("sync"))).status, 200);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
    const requests: Request[] = [];
    const responses = [
        Response.json([{ user_id: "owner", google_oauth_id: 7 }]), ...reads(),
        Response.json({ items: [cancelled], nextSyncToken: "after" }), ok(), ok(),
    ];
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(new Request(input, init));
        return responses.shift();
    });
    assert.equal((await POST(request("exists"))).status, 200);
    assert.equal(query(requests[0]).get("channel_id"), "eq.channel");
    assert.equal(query(requests[0]).get("resource_id"), "eq.resource");
    assert.equal(query(requests[1]).get("user_id"), "eq.owner");
    assert.equal(query(requests[1]).get("id"), "eq.7");
    assert.equal(requests[5].method, "DELETE");
    assert.equal((await requests[6].json()).sync_cursor, "after");
});

test("failure to save a refreshed token stops sync before Google event reads", async (t) => {
    const refresh = t.mock.method(globalThis, "fetch", async () => Response.json({ access_token: "new", expires_in: 3600 }));
    const expired = { ...account, token_expiry: "2000-01-01", refresh_token_encrypted: encrypt("refresh") };
    const { client, requests } = database(Response.json(expired), failed());
    await assert.rejects(syncGoogleCalendarAccount(client, "owner", { accountId: 7 }), { status: 500 });
    assert.equal(refresh.mock.callCount(), 1);
    assert.equal(requests.length, 2);
    assert.equal(query(requests[1]).get("user_id"), "eq.owner");
    assert.equal(query(requests[1]).get("id"), "eq.7");
});
