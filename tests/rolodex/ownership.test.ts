import assert from "node:assert/strict";
import test from "node:test";
import { database } from "../support/database";
import { createTodo } from "@/server/rolodex/todos";
import { createNote } from "@/server/rolodex/notes";
import { addWebsite } from "@/server/rolodex/websites";
import { addContactInfo } from "@/server/rolodex/contact-info";
import { createCompliment } from "@/server/rolodex/compliments";
import { linkAttendeeToContact } from "@/server/google-calendar/linking";

test("a missing or inaccessible contact cannot receive related records", async () => {
    const { client, requests } = database(...Array.from({ length: 6 }, () => Response.json([])));
    const peopleId = 73;
    for (const operation of [
        () => createTodo(client, "owner", { peopleId, task: "follow up" }),
        () => createNote(client, "owner", { peopleId, note: "Hello" }),
        () => addWebsite(client, "owner", { peopleId, url: "https://example.test" }),
        () => addContactInfo(client, "owner", { peopleId, type: "email", value: "test@example.test" }),
        () => createCompliment(client, "owner", { peopleId, compliment: "Thanks", receivedAt: null, sourceName: null, context: null }),
        () => linkAttendeeToContact(client, "owner", { peopleId, attendeeEmail: "test@example.test" }),
    ]) {
        await assert.rejects(operation, { status: 404 });
    }
    assert.equal(requests.length, 6);
    for (const request of requests) {
        const url = new URL(request.url);
        assert.equal(request.method, "GET");
        assert.equal(url.pathname, "/rest/v1/people");
        assert.equal(url.searchParams.get("user_id"), "eq.owner");
        assert.equal(url.searchParams.get("id"), "eq.73");
    }
});

test("only owned mentioned contacts are linked to the saved note", async () => {
    const { client, requests } = database(
        Response.json([{ id: 73 }]), Response.json({ id: 9 }), Response.json([{ id: 5 }]), new Response(null, { status: 201 })
    );
    await createNote(client, "owner", { peopleId: 73, note: "@[Jo](5) @[Dee](7) @[Jo](5)" });
    assert.equal(new URL(requests[2].url).searchParams.get("user_id"), "eq.owner");
    assert.deepEqual(await requests[3].json(), [{ user_id: "owner", note_id: 9, mentioned_people_id: 5 }]);
});
