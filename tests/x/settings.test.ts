import assert from "node:assert/strict";
import test from "node:test";
import { decrypt, encrypt } from "@/lib/crypto";
import { fetchXJson } from "@/lib/x";
import { ApiError } from "@/server/api/route";
import { deleteXSettings, getXSettings, requireXToken, saveXSettings } from "@/server/user/x-settings";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
process.env.ENCRYPTION_KEY = "ca".repeat(32);
const token = "synthetic-x-token%2Babc==";
const lookup = (userId: string) => fetchXJson(userId, "/users/by/username/test", { "user.fields": "name" });

// Keep the actual Supabase query builder and encryption. Only replace the HTTP transport.
function mockServices(mock: typeof test.mock, respond = () => Response.json({ data: { name: "Test" } })) {
    const rows = new Map<string, string>();
    const requests: Request[] = [];
    mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) {
            requests.push(request);
            return respond();
        }

        assert.equal(url.pathname, "/rest/v1/user_x_settings");
        assert.equal(request.headers.get("authorization"), "Bearer test-service-key");
        if (request.method === "POST") {
            const body = await request.json();
            assert.deepEqual(Object.keys(body).sort(), ["bearer_token_encrypted", "user_id"]);
            rows.set(body.user_id, body.bearer_token_encrypted);
            return new Response(null, { status: 201 });
        }
        const filter = url.searchParams.get("user_id");
        assert.ok(filter && filter.startsWith("eq."));
        const id = filter.slice(3);
        if (request.method === "DELETE") {
            rows.delete(id);
            return new Response(null, { status: 204 });
        }
        const row = { user_id: id, bearer_token_encrypted: rows.get(id) };
        const field = url.searchParams.get("select");
        assert.ok(field === "user_id" || field === "bearer_token_encrypted");
        return Response.json(rows.has(id) ? [{ [field]: row[field] }] : []);
    });
    return { rows, requests };
}

test("saving, replacing and deleting a token affect only its owner and return only presence", async (t) => {
    const { rows, requests } = mockServices(t.mock);
    assert.deepEqual(await getXSettings("alice"), { hasToken: false });
    assert.deepEqual(await saveXSettings("alice", "  " + token + "  "), { hasToken: true });
    assert.deepEqual(await getXSettings("alice"), { hasToken: true });
    assert.deepEqual(await getXSettings("bob"), { hasToken: false });
    const ciphertext = rows.get("alice");
    assert.ok(ciphertext && !ciphertext.includes(token));
    assert.equal(await requireXToken("alice"), token);
    await saveXSettings("bob", "other-token");
    await saveXSettings("alice", "replacement");
    assert.equal(await requireXToken("alice"), "replacement");
    assert.deepEqual(await deleteXSettings("alice"), { hasToken: false });
    assert.deepEqual(await getXSettings("alice"), { hasToken: false });
    await assert.rejects(lookup("alice"), { status: 428 });
    assert.equal(await requireXToken("bob"), "other-token");
    assert.equal(requests.length, 0);
});

test("the ciphertext cannot be moved to another account or used as another kind of secret", async (t) => {
    const { rows, requests } = mockServices(t.mock);
    await saveXSettings("alice", token);
    const ciphertext = rows.get("alice");
    assert.ok(ciphertext);
    assert.throws(() => decrypt(ciphertext));
    rows.set("bob", ciphertext);
    await assert.rejects(lookup("bob"), { status: 422 });
    rows.set("alice", encrypt("unrelated-secret"));
    await assert.rejects(lookup("alice"), { status: 422 });
    assert.equal(requests.length, 0);
});

test("invalid input never replaces a saved token", async (t) => {
    mockServices(t.mock);
    await saveXSettings("alice", token);
    for (const invalid of [undefined, 42, "", "  ", "Bearer token", "foo\r\nbar", "a".repeat(4097)]) {
        await assert.rejects(saveXSettings("alice", invalid), { status: 400 });
    }
    assert.equal(await requireXToken("alice"), token);
});

test("X receives only the caller's credential in an uncached, non-redirecting request", async (t) => {
    const { requests } = mockServices(t.mock);
    await saveXSettings("alice", token);
    await saveXSettings("bob", "other-token");
    assert.deepEqual(await lookup("alice"), { data: { name: "Test" } });
    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.equal(request.url, "https://api.x.com/2/users/by/username/test?user.fields=name");
    assert.equal(request.headers.get("authorization"), "Bearer " + token);
    assert.equal(request.cache, "no-store");
    assert.equal(request.redirect, "error");
});

test("X response bodies and network errors never reach the caller", async (t) => {
    const { requests } = mockServices(t.mock, () => {
        if (requests.length === 1) return Response.json({ detail: token }, { status: 401 });
        throw new Error("Request failed with token " + token);
    });
    await saveXSettings("alice", token);
    for (const status of [422, 502]) {
        await assert.rejects(lookup("alice"), (error) => {
            assert.ok(error instanceof ApiError);
            assert.equal(error.status, status);
            assert.equal(error.body, undefined);
            assert.ok(!error.message.includes(token));
            return true;
        });
    }
    assert.equal(requests.length, 2);
});

test("a missing or malformed encryption key leaves the saved token intact", async (t) => {
    const { requests } = mockServices(t.mock);
    await saveXSettings("alice", token);
    const key = process.env.ENCRYPTION_KEY;
    try {
        for (const invalid of ["", "zz".repeat(32)]) {
            process.env.ENCRYPTION_KEY = invalid;
            await assert.rejects(saveXSettings("alice", "replacement"), { status: 503 });
            await assert.rejects(lookup("alice"), { status: 503 });
        }
    } finally {
        process.env.ENCRYPTION_KEY = key;
    }
    assert.equal(await requireXToken("alice"), token);
    assert.equal(requests.length, 0);
});
