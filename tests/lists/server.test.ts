import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { parseStageMembers, setListMemberStage } from "@/server/rolodex/list-members";
import {
    createRolodexList,
    parseListStages,
    requiredRolodexId,
    uniquePositiveIds,
} from "@/server/rolodex/lists";
import { setDefaultList } from "@/server/user/profile";

// Use Supabase's query builder and replace only the HTTP transport.
function database(...responses: Response[]) {
    const requests: Request[] = [];
    const client = createClient("https://supabase.invalid", "test-key", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
            fetch: async (input, init) => {
                requests.push(new Request(input, init));
                return responses.shift() ?? Response.json({}, { status: 400 });
            },
        },
    });
    return { client, requests };
}

test("list and stage IDs must fit the database key type", () => {
    assert.equal(requiredRolodexId("23", "id"), 23);
    assert.deepEqual(uniquePositiveIds([1, "1", 2]), [1, 2]);
    for (const id of [true, [1], 1.5, -5, 0, 2_147_483_648, "1e3", "0x10"]) {
        assert.throws(() => requiredRolodexId(id, "id"), { status: 400 });
        assert.throws(() => parseListStages([{ id, name: "Reached" }]), { status: 400 });
    }
});

test("a stage move accepts one member or a bounded selection", () => {
    assert.deepEqual(parseStageMembers({ people_id: 12 }), { peopleId: 12 });
    assert.deepEqual(parseStageMembers({ people_ids: [1, 1, 2] }), { peopleIds: [1, 2] });
    for (const body of [
        {}, { people_ids: [true] }, { people_ids: [] }, { people_ids: [1], people_id: 2 },
        { people_ids: Array(101).fill(1) },
    ]) {
        assert.throws(() => parseStageMembers(body), { status: 400 });
    }
});

test("a group move makes one scoped write and only reports members still in the list", async () => {
    const { client, requests } = database(Response.json([{ people_id: 12 }, { people_id: 13 }]));
    const updated = await setListMemberStage(client, "alice", { listId: 4, stageId: null, peopleIds: [12, 13, 14] });
    assert.deepEqual(updated, [12, 13]);
    assert.equal(requests.length, 1);
    const [request] = requests;
    assert.equal(request.method, "PATCH");
    assert.deepEqual(await request.json(), { stage_id: null });
    const url = new URL(request.url);
    assert.equal(url.pathname, "/rest/v1/rolodex_list_members");
    assert.equal(url.searchParams.get("user_id"), "eq.alice");
    assert.equal(url.searchParams.get("list_id"), "eq.4");
    assert.equal(url.searchParams.get("people_id"), "in.(12,13,14)");
});

test("a missing single member or a deleted stage returns 404", async () => {
    const { client } = database(Response.json([]), Response.json({ code: "23503" }, { status: 409 }));
    const input = { listId: 4, stageId: 9 };
    await assert.rejects(setListMemberStage(client, "alice", { ...input, peopleId: 1 }), { status: 404 });
    await assert.rejects(setListMemberStage(client, "alice", { ...input, peopleIds: [1, 2] }), { status: 404 });
});

test("a new list rejects existing stages and stale contacts before writing", async () => {
    const { client, requests } = database(Response.json([{ id: 4 }]));
    await assert.rejects(createRolodexList(client, "alice", {
        name: "Pipeline", stages: [{ id: 8, name: "First", target: null }],
    }), { status: 400 });
    await assert.rejects(createRolodexList(client, "alice", {
        name: "Pipeline", peopleIds: [4, 5],
    }), { status: 409 });
    assert.deepEqual(requests.map(request => request.method), ["GET"]);
    assert.equal(new URL(requests[0].url).searchParams.get("user_id"), "eq.alice");
});

test("failure to add initial members cleans up only the newly created list", async () => {
    const { client, requests } = database(
        Response.json([{ id: 2 }]), Response.json({ id: 4 }),
        Response.json({ code: "23503" }, { status: 409 }), new Response(null, { status: 204 })
    );
    await assert.rejects(createRolodexList(client, "alice", {
        name: "Search results", peopleIds: [2],
    }), { status: 409 });
    assert.deepEqual(requests.map(request => request.method), ["GET", "POST", "POST", "DELETE"]);
    const url = new URL(requests[3].url);
    assert.equal(url.pathname, "/rest/v1/rolodex_lists");
    assert.equal(url.searchParams.get("user_id"), "eq.alice");
    assert.equal(url.searchParams.get("id"), "eq.4");
});

test("a stage conflict survives an unsuccessful cleanup", async (t) => {
    t.mock.method(console, "error", () => {});
    const { client, requests } = database(
        Response.json({ id: 4 }), Response.json({ code: "P0002" }, { status: 400 }),
        Response.json({ message: "Unavailable" }, { status: 503 })
    );
    await assert.rejects(createRolodexList(client, "alice", {
        name: "Pipeline", stages: [{ name: "First", target: 5 }],
    }), { status: 409 });
    assert.deepEqual(requests.map(request => request.method), ["POST", "POST", "DELETE"]);
    assert.equal(new URL(requests[1].url).pathname, "/rest/v1/rpc/save_rolodex_list_stages");
});

test("defaults can be cleared or set to an owned list only", async (t) => {
    const { client, requests } = database(Response.json([]), Response.json([{ id: 4 }]));
    const save = t.mock.method(client.auth, "updateUser", async () => ({ error: null }));
    await assert.rejects(setDefaultList(client, "alice", true), { status: 400 });
    await assert.rejects(setDefaultList(client, "alice", 3), { status: 404 });
    assert.equal(save.mock.callCount(), 0);
    assert.equal(new URL(requests[0].url).searchParams.get("user_id"), "eq.alice");
    await setDefaultList(client, "alice", 4);
    await setDefaultList(client, "alice", null);
    assert.deepEqual(save.mock.calls.map(call => call.arguments[0]), [
        { data: { default_list_id: 4 } }, { data: { default_list_id: null } },
    ]);
});
