import assert from "node:assert/strict";
import test from "node:test";
import { fetchLinkedInProfile, parseLinkedInUrl } from "@/lib/linkedin";
import { ApiError } from "@/server/api/route";
import {
    checkContactExists, contactPage, createContact, listContacts, parseContactUpdate, updateContact,
} from "@/server/rolodex/contacts";
import { linkLinkedInProfile } from "@/server/rolodex/social-links";
import { database, noUpdatedRow, person } from "../support/database";

test("contact pages have stable ordering, private media, and notes attached to their calendar events", async () => {
    const notes = [
        { id: 2, created_at: "2026-01-14", calendar_event_id: null },
        { id: 1, created_at: "2026-01-15", calendar_event_id: 14 },
    ];
    const { client, requests } = database(Response.json([{
        ...person,
        custom_profile_image_url: "alice/21/profile.jpg",
        people_notes: notes,
        people_websites: notes.slice().reverse(),
        people_calendar_events: [{ id: 8, event_start: "2026-01-11" }, { id: 14, event_start: "2026-01-15" }],
    }]));
    const [contact] = await listContacts(client, "alice", { limit: 10, offset: 20 });
    const query = new URL(requests[0].url).searchParams;
    assert.equal(query.get("user_id"), "eq.alice");
    assert.equal(query.get("order"), "created_at.desc,id.desc");
    assert.equal(query.get("offset"), "20");
    assert.equal(query.get("limit"), "10");
    assert.equal(contact.custom_profile_image_url, "/api/media/contact-images/alice/21/profile.jpg");
    assert.equal(contact.notes[0].calendar_event_id, 14);
    assert.equal(contact.calendar_events[0].id, 14);
    assert.equal(contact.websites[0].id, 2);
    assert.deepEqual(contact.touchpoints, []);
    assert.equal(contact.x_profile, null);
});

test("contact edits retain explicit clears and false, discard unrelated fields and reject malformed values", () => {
    assert.deepEqual(parseContactUpdate({ people_id: 3, user_id: "bob", hidden: false, custom_bio: " ", name: " Sam " }), {
        peopleId: 3, fields: { hidden: false, custom_bio: null, name: "Sam" },
    });
    for (const fields of [
        {}, { hidden: "false" }, { custom_bio: {} }, { name: " " }, { last_touchpoint: "yesterday" },
        { name: "Sam", people_id: true },
    ]) {
        assert.throws(() => parseContactUpdate({ people_id: 3, ...fields }), { status: 400 });
    }
});

test("a rejected contact edit cleans up only its own freshly recorded touchpoint", async () => {
    const { client, requests } = database(
        Response.json({ id: 57 }), noUpdatedRow(), new Response(null, { status: 204 })
    );
    const input = parseContactUpdate({ people_id: 21, last_touchpoint: "2026-01-15" });
    await assert.rejects(updateContact(client, "alice", input), { status: 404 });
    assert.deepEqual(requests.map(r => r.method), ["POST", "PATCH", "DELETE"]);
    const cleanup = new URL(requests[2].url);
    assert.equal(cleanup.pathname, "/rest/v1/people_touchpoints");
    assert.equal(cleanup.searchParams.get("id"), "eq.57");
    assert.equal(cleanup.searchParams.get("people_id"), "eq.21");
    assert.equal(cleanup.searchParams.get("user_id"), "eq.alice");
});

test("LinkedIn matching requires a complete slug and returns the existing contact for a funnel", async () => {
    assert.equal(parseLinkedInUrl("https://notlinkedin.com/in/sam"), null);
    assert.equal(parseLinkedInUrl("https://linkedin.com/in/sam.invalid"), null);
    const { client, requests } = database(Response.json([{ people_id: 21 }]));
    await assert.rejects(createContact(client, "alice", { handle: "https://fr.linkedin.com/in/Sam_A/?trk=1" }), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 409);
        assert.equal(error.body?.contact_id, 21);
        return true;
    });
    assert.equal(requests.length, 1);
    const query = new URL(requests[0].url).searchParams;
    assert.equal(query.get("user_id"), "eq.alice");
    const pattern = new RegExp(query.get("linkedin_url")!.slice("imatch.".length), "i");
    assert.ok(pattern.test("https://www.linkedin.com/in/sam_a/"));
    assert.ok(!pattern.test("https://www.linkedin.com/in/sam_a-b"));
    assert.ok(!pattern.test("https://www.linkedin.com/in/samza"));
});

test("a failed LinkedIn replacement never deletes or detaches the original profile", async () => {
    const { client, requests } = database(
        Response.json([person]), Response.json([{ id: 45, linkedin_url: "https://www.linkedin.com/in/sam" }]),
        Response.json([]), Response.json({ code: "42501" }, { status: 403 })
    );
    await assert.rejects(linkLinkedInProfile(client, "alice", {
        peopleId: 21, linkedInUrl: "linkedin.com/company/example",
    }), { status: 500 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "GET", "GET", "PATCH"]);
    const update = new URL(requests[3].url).searchParams;
    assert.equal(update.get("user_id"), "eq.alice");
    assert.equal(update.get("people_id"), "eq.21");
    assert.equal(update.get("id"), "eq.45");
});

test("lookup errors are not treated as absence, and names cannot act as search patterns", async () => {
    const { client, requests } = database(
        Response.json({ message: "Offline" }, { status: 503 }), Response.json([{ id: 3 }, { id: 4 }])
    );
    await assert.rejects(checkContactExists(client, "alice", { xUsername: "Sam_1" }), { status: 500 });
    assert.equal(new URL(requests[0].url).searchParams.get("username"), "eq.sam_1");
    const input = { name: "A.*(B)%_" };
    assert.deepEqual(await checkContactExists(client, "alice", input), { exists: false });
    const filter = new URL(requests[1].url).searchParams.get("name")!;
    const pattern = new RegExp(filter.slice("imatch.".length));
    assert.ok(pattern.test(input.name));
    assert.ok(!pattern.test("ABC"));
});

test("page limits are bounded and malformed paging never reaches the database", () => {
    assert.deepEqual(contactPage(new URLSearchParams()), { limit: 500, offset: 0 });
    assert.deepEqual(contactPage(new URLSearchParams("limit=2000&offset=4")), { limit: 1000, offset: 4 });
    for (const query of ["limit=abc", "offset=-1", "limit=0", "offset=3.5"]) {
        assert.throws(() => contactPage(new URLSearchParams(query)), { status: 400 });
    }
});

test("LinkedIn fallback keeps the request URL and provider error out of logs", async (t) => {
    const logs = [t.mock.method(console, "error", () => {}), t.mock.method(console, "log", () => {})];
    t.mock.method(globalThis, "fetch", async () => { throw new Error("sensitive-provider-error"); });
    const profile = await fetchLinkedInProfile("https://www.linkedin.com/in/private-profile");
    assert.equal(profile?.linkedinUrl, "https://www.linkedin.com/in/private-profile");
    for (const log of logs) {
        for (const call of log.mock.calls) {
            assert.doesNotMatch(call.arguments.map(String).join(" "), /private-profile|sensitive-provider-error/);
        }
    }
});

test("extension preflight only offers to update a same-name contact with no competing profile", async () => {
    for (const taken of [false, true]) {
        const { client } = database(Response.json([]), Response.json([{ id: 5 }]), Response.json(taken ? [{ id: 4 }] : []));
        const result = await checkContactExists(client, "alice", { name: "Sam", linkedinUrl: "linkedin.com/in/sam" });
        assert.deepEqual(result, taken ? { exists: false } : { exists: true, matchedBy: "name", contactId: 5 });
    }
});

test("international LinkedIn slugs match encoded and literal legacy URLs but cannot contain URL separators", async () => {
    const linkedinUrl = "https://www.linkedin.com/in/jos%C3%A9/";
    assert.equal(parseLinkedInUrl(linkedinUrl)?.path, "in/josé");
    assert.equal(parseLinkedInUrl("linkedin.com/in/José")?.url, linkedinUrl.slice(0, -1));
    for (const suffix of ["bad%ZZ", "abc%2Fdef", "a%2Eb", "%23", "%3F", "%5C"]) {
        assert.equal(parseLinkedInUrl("linkedin.com/in/" + suffix), null);
    }
    const { client, requests } = database(Response.json([{ people_id: 1 }]));
    await checkContactExists(client, "alice", { linkedinUrl });
    const pattern = new RegExp(new URL(requests[0].url).searchParams.get("linkedin_url")!.slice("imatch.".length), "i");
    assert.ok(pattern.test(linkedinUrl));
    assert.ok(pattern.test("linkedin.com/in/josé"));
    assert.ok(!pattern.test("linkedin.com/in/josé-2"));
});
