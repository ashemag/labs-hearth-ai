import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "@/server/rolodex/imessage/sync";
import { linkHandleToContact } from "@/server/rolodex/imessage/unmatched";
import { database, person } from "../support/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";

const handle = "private-handle@example.com";
const contactName = "Private Name";
const privateMessage = "Private message body";
const messageDate = "2026-05-01T15:00:00.000Z";

test("a handle collision rejects the assignment before changing any messages", async () => {
    const { client, requests } = database(Response.json([person]), Response.json([{ people_id: 8 }]));
    await assert.rejects(linkHandleToContact(client, "alice", { people_id: 21, handle_id: handle }, false), { status: 409 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "GET"]);
    for (const request of requests) assert.equal(new URL(request.url).searchParams.get("user_id"), "eq.alice");
});

test("a missing contact prevents all message and storage writes", async () => {
    const { client, requests } = database(Response.json([]));
    await assert.rejects(linkHandleToContact(client, "alice", { people_id: 21, handle_id: handle }, false), { status: 404 });
    assert.deepEqual(requests.map(r => r.method), ["GET"]);
});

test("manual assignment updates only the user's unmatched messages and reports the linked count", async () => {
    const { client, requests } = database(
        Response.json([{ ...person, custom_profile_image_url: "manual" }]), Response.json([]),
        new Response(null, { status: 201 }), new Response(null, { status: 204, headers: { "content-range": "*/4" } }),
        Response.json({ message_date: messageDate }), new Response(null, { status: 204 })
    );
    const result = await linkHandleToContact(client, "alice", { people_id: 21, handle_id: handle }, false);
    assert.deepEqual(result, { success: true, linked: 4 });
    const messages = new URL(requests[3].url).searchParams;
    assert.equal(messages.get("people_id"), "is.null");
    assert.equal(messages.get("handle_id"), "eq." + handle);
    assert.equal(messages.get("user_id"), "eq.alice");
    assert.equal(new URL(requests[5].url).searchParams.get("user_id"), "eq.alice");
});

for (const scenario of ["shared name", "shared email", "unique email"]) {
    const ambiguous = scenario !== "unique email";
    test(`sync keeps private data out of logs and scopes writes (${scenario})`, async (t) => {
        const requests: Request[] = [];
        const logs = [t.mock.method(console, "log", () => {}), t.mock.method(console, "error", () => {})];
        const user = { id: "alice", email: "alice@example.com" };
        const email = [{ type: "email", value: handle }];
        const contacts = [{ id: 21, name: contactName, people_contact_info: scenario === "shared name" ? [] : email }];
        if (scenario === "shared name") contacts.push({ id: 22, name: contactName, people_contact_info: [] });
        if (scenario === "shared email") contacts.push({ id: 22, name: "Other", people_contact_info: email });
        t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
            const request = new Request(input, init);
            switch (new URL(request.url).pathname) {
                case "/auth/v1/user": return Response.json(user);
                case "/rest/v1/allowlist": return Response.json([{ email: user.email }]);
                case "/rest/v1/user_payments": return Response.json([{ status: "completed" }]);
                default:
                    requests.push(request);
                    if (request.method === "GET") return Response.json(contacts);
                    if (request.method === "POST") return Response.json({ code: "23505" }, { status: 409 });
                    return new Response(null, { status: 204 });
            }
        });
        const req = new NextRequest("https://app.invalid/api/rolodex/imessage-sync", {
            method: "POST",
            headers: { authorization: "Bearer test-session" },
            body: JSON.stringify({ messages: [{
                handle_id: handle, contact_name: contactName, last_message_date: messageDate,
                messages: [{ message_id: 3, text: privateMessage, is_from_me: true, date: messageDate }],
            }] }),
        });
        const response = await POST(req, { params: Promise.resolve({}) });
        assert.equal(response.status, 200);
        assert.equal((await response.json()).matched, ambiguous ? 0 : 1);
        assert.deepEqual(requests.map(r => r.method), ambiguous ? ["GET", "POST", "PATCH"] : ["GET", "POST", "PATCH", "PATCH"]);
        for (const request of requests.filter(r => r.method === "PATCH")) {
            assert.equal(new URL(request.url).searchParams.get("user_id"), "eq.alice");
        }
        const patch = await requests[2].json();
        assert.equal(patch.message_text, privateMessage);
        assert.equal(patch.people_id, ambiguous ? undefined : 21);
        for (const log of logs) assert.equal(log.mock.callCount(), 0);
    });
}

test("an explicit choice links unmatched messages to an existing shared phone owner without duplicating the number", async () => {
    const { client, requests } = database(
        Response.json([{ ...person, custom_profile_image_url: "manual" }]),
        Response.json([{ people_id: 9 }, { people_id: 21 }]),
        new Response(null, { status: 204, headers: { "content-range": "*/2" } }),
        Response.json(null)
    );
    const result = await linkHandleToContact(client, "alice", { handle_id: "+14155550100", people_id: 21 }, false);
    assert.deepEqual(result, { success: true, linked: 2 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "GET", "PATCH", "GET"]);
    const variants = new URL(requests[1].url).searchParams.get("value");
    assert.equal(variants, "in.(4155550100,+4155550100,14155550100,+14155550100)");
    assert.equal(new URL(requests[2].url).searchParams.get("people_id"), "is.null");
    assert.deepEqual(await requests[2].json(), { people_id: 21 });
});
