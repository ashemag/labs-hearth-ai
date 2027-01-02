import assert from "node:assert/strict";
import test from "node:test";
import { encrypt } from "@/lib/crypto";
import { createBearerClient } from "@/lib/supabase/server";
import { extractXUsername } from "@/lib/x";
import { ApiError } from "@/server/api/route";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.ENCRYPTION_KEY = "cd".repeat(32);
// The contacts module also loads the LinkedIn client.
process.env.OPENAI_API_KEY = "test-only";

const person = { id: 42, custom_profile_image_url: null, name: "Alex", created_at: "2026-01-01" };
const account = { id: "123", username: "Alex_1", name: "Alex", description: "Writer", verified: true };
const userId = "alice";

function services(mock: typeof test.mock, duplicate?: "username" | "x_user_id" | "concurrent") {
    const client = createBearerClient("session");
    const calls: string[] = [];
    let triedInsert = false;
    mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const { origin, pathname, searchParams } = new URL(request.url);
        const call = request.method + " " + pathname;
        calls.push(call);
        if (origin === "https://api.x.com") {
            assert.equal(pathname, "/2/users/by/username/alex_1");
            assert.equal(request.headers.get("authorization"), "Bearer profile-token");
            return Response.json({ data: account });
        }
        assert.equal(origin, process.env.NEXT_PUBLIC_SUPABASE_URL);
        if (call === "GET /rest/v1/user_x_settings") {
            assert.equal(request.headers.get("authorization"), "Bearer service");
            assert.equal(searchParams.get("user_id"), "eq.alice");
            return Response.json([{ bearer_token_encrypted: encrypt("profile-token", "x-bearer:alice") }]);
        }
        assert.equal(request.headers.get("authorization"), "Bearer session");
        if (request.method !== "POST") assert.equal(searchParams.get("user_id"), "eq.alice");
        switch (call) {
            case "GET /rest/v1/people":
                assert.equal(searchParams.get("id"), "eq.42");
                return Response.json({ ...person, custom_profile_image_url: "/api/media/my-photo" });
            case "GET /rest/v1/people_x_profiles": {
                if (searchParams.get("select") === "id") {
                    assert.equal(searchParams.get("people_id"), "eq.42");
                    return Response.json([{ id: 8 }]);
                }
                const field = searchParams.has("username") ? "username" : "x_user_id";
                assert.equal(searchParams.get(field), field === "username" ? "eq.alex_1" : "eq.123");
                const taken = duplicate === field || (duplicate === "concurrent" && triedInsert);
                return Response.json(taken ? [{ people_id: 23 }] : []);
            }
            case "POST /rest/v1/people":
                assert.deepEqual(await request.json(), { user_id: userId, name: "Alex" });
                return Response.json(person);
            case "POST /rest/v1/people_x_profiles": {
                const body = await request.json();
                assert.equal(body.user_id, userId);
                assert.equal(body.people_id, 42);
                assert.equal(body.x_user_id, "123");
                assert.equal(body.username, "alex_1");
                triedInsert = true;
                if (duplicate === "concurrent") return Response.json({ code: "23505" }, { status: 409 });
                return Response.json({ id: 1 });
            }
            case "PATCH /rest/v1/people_x_profiles": {
                assert.equal(searchParams.get("id"), "eq.8");
                assert.equal(searchParams.get("people_id"), "eq.42");
                const body = await request.json();
                assert.equal(body.x_user_id, "123");
                assert.equal(body.username, "alex_1");
                return Response.json({ id: 8 });
            }
            case "DELETE /rest/v1/people":
                assert.equal(searchParams.get("id"), "eq.42");
                return new Response(null, { status: 204 });
            default:
                throw new Error("Unexpected call " + call);
        }
    });
    return { client, calls };
}

test("X profile parsing accepts bare handles and profile URLs only on supported hosts", () => {
    for (const input of ["Alex_1", "@ALEX_1", "https://mobile.twitter.com/Alex_1?s=2", "x.com/alex_1/status/123"]) {
        assert.equal(extractXUsername(input), "alex_1");
    }
    for (const input of ["https://notx.com/other", "x.com/home", "@bad-name", "@", "a".repeat(16)]) {
        assert.equal(extractXUsername(input), null);
    }
});

test("social imports reject invalid handles before creating contacts or spending X credits", async (t) => {
    const { createContact } = await import("@/server/rolodex/contacts");
    const { client, calls } = services(t.mock);
    await assert.rejects(createContact(client, userId, { handle: "https://notx.com/other" }), { status: 400 });
    assert.deepEqual(calls, []);
});

test("new contacts store the provider ID and normalized profile without returning the ID", async (t) => {
    const { createContact } = await import("@/server/rolodex/contacts");
    const { client } = services(t.mock);
    const contact = await createContact(client, userId, { handle: "@Alex_1" });
    assert.equal(contact.id, 42);
    assert.equal(contact.x_profile?.username, "alex_1");
    assert.equal(contact.x_profile?.bio, "Writer");
    assert.equal(contact.x_profile?.verified, true);
    assert.ok(contact.x_profile && !("x_user_id" in contact.x_profile));
});

test("linking checks for legacy handles on other contacts without using X credits", async (t) => {
    const { linkXProfile } = await import("@/server/rolodex/social-links");
    const { client, calls } = services(t.mock, "username");
    await assert.rejects(linkXProfile(client, userId, { peopleId: 42, handle: "@Alex_1" }), { status: 409 });
    assert.deepEqual(calls, ["GET /rest/v1/people", "GET /rest/v1/people_x_profiles"]);
});

test("relinking updates the owned profile and preserves the contact’s custom photo", async (t) => {
    const { linkXProfile } = await import("@/server/rolodex/social-links");
    const { client, calls } = services(t.mock);
    const linked = await linkXProfile(client, userId, { peopleId: 42, handle: "@Alex_1" });
    assert.equal(linked.x_profile.username, "alex_1");
    assert.equal(linked.custom_profile_image_url, "/api/media/my-photo");
    assert.deepEqual(calls.filter((call) => !call.startsWith("GET")), ["PATCH /rest/v1/people_x_profiles"]);
});

for (const scenario of ["x_user_id", "concurrent"] as const) {
    test(`a duplicate by ${scenario} returns the existing contact and leaves no new person`, async (t) => {
        const { createContact } = await import("@/server/rolodex/contacts");
        const { client, calls } = services(t.mock, scenario);
        await assert.rejects(createContact(client, userId, { handle: "@Alex_1" }), (error) => {
            assert.ok(error instanceof ApiError);
            assert.equal(error.status, 409);
            assert.equal(error.body?.contact_id, 23);
            return true;
        });
        const writes = calls.filter((call) => !call.startsWith("GET"));
        assert.deepEqual(writes, scenario === "concurrent" ? [
            "POST /rest/v1/people", "POST /rest/v1/people_x_profiles", "DELETE /rest/v1/people",
        ] : []);
    });
}
