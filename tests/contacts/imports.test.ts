import assert from "node:assert/strict";
import test from "node:test";
import { importLinkedInContact } from "@/server/rolodex/imports/linkedin";
import { importXContact } from "@/server/rolodex/imports/x";
import { database, noUpdatedRow, person } from "../support/database";

process.env.OPENAI_API_KEY = "";

const existing = { id: 7, people_id: 21, updated_at: "2026-01-02" };
const xProfile = { username: "sam_1", display_name: "Sam", bio: "Writer", location: null, profile_image_url: null };

test("X imports keep provider IDs, preserve custom fields, and save pinned text separately from private notes", async (t) => {
    const { client, requests } = database(
        Response.json([existing]), Response.json(xProfile), Response.json({ ...person, custom_bio: "My description" }),
        new Response(null, { status: 204 })
    );
    // No external provider requests when user note embeddings are disabled.
    const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network access"); });
    const log = t.mock.method(console, "log", () => {});
    const result = await importXContact(client, "alice", {
        username: "@SAM_1", name: "Sam", bio: "Writer", pinnedTweet: "Public", note: "Private",
        profileImageUrl: "https://unrelated.invalid/image",
    });
    assert.equal(result.isNew, false);
    assert.equal(result.contact.custom_bio, "My description");
    assert.deepEqual(result.contact.x_profile, xProfile);
    assert.deepEqual(requests.map(r => r.method), ["GET", "PATCH", "GET", "POST"]);
    const query = new URL(requests[1].url).searchParams;
    assert.equal(query.get("user_id"), "eq.alice");
    assert.equal(query.get("id"), "eq.7");
    assert.equal(query.get("people_id"), "eq.21");
    assert.equal(query.get("updated_at"), "eq.2026-01-02");
    assert.ok(!("x_user_id" in await requests[1].json()));
    assert.deepEqual(await requests[3].json(), [
        { user_id: "alice", people_id: 21, note: "Public", source_type: "auto", embedding: null },
        { user_id: "alice", people_id: 21, note: "Private", source_type: "rolodex", embedding: null },
    ]);
    assert.equal(log.mock.callCount(), 0);
    assert.equal(network.mock.callCount(), 0);
});

test("a name collision cannot replace another LinkedIn profile or delete the original contact", async () => {
    const { client, requests } = database(
        Response.json([]), Response.json([{ id: 11 }]), Response.json([{ id: 9 }]), Response.json(person),
        Response.json({ code: "23505" }, { status: 409 }), new Response(null, { status: 204 })
    );
    await assert.rejects(importLinkedInContact(client, "alice", { name: "Sam", linkedinUrl: "linkedin.com/in/sam" }), {
        status: 409,
    });
    assert.deepEqual(requests.map(r => r.method), ["GET", "GET", "GET", "POST", "POST", "DELETE"]);
    assert.equal(new URL(requests[2].url).searchParams.get("people_id"), "eq.11");
    assert.equal(new URL(requests[5].url).searchParams.get("id"), "eq.21");
    assert.equal(new URL(requests[5].url).searchParams.get("user_id"), "eq.alice");
});

test("a concurrent profile change aborts an import without writing to an existing contact", async () => {
    const { client, requests } = database(Response.json([existing]), noUpdatedRow());
    await assert.rejects(importXContact(client, "alice", { username: "sam_1" }), { status: 409 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "PATCH"]);
});

test("LinkedIn imports keep the extension response shape and the formatted experience note", async () => {
    const address = "https://www.linkedin.com/in/sam";
    const profile = { linkedin_url: address, headline: null, profile_image_url: null, location: null };
    const { client, requests } = database(
        Response.json([]), Response.json([]), Response.json(person), Response.json(profile),
        Response.json(person), new Response(null, { status: 204 })
    );
    const result = await importLinkedInContact(client, "alice", {
        name: "Sam", linkedinUrl: address + "/?trk=example",
        experience: [{ title: "Editor", company: "Hearth", dates: "2025" }],
        education: [{ school: "College", degree: "BA" }],
    });
    assert.equal(result.isNew, true);
    assert.deepEqual(result.contact.linkedin_profile, profile);
    const [note] = await requests[5].json();
    assert.match(note.note, /Editor at Hearth \(2025\)/);
    assert.match(note.note, /College - BA/);
    assert.ok(note.note.endsWith(address));
});

test("failed note writes surface a partial save without deleting a linked person", async () => {
    const { client, requests } = database(
        Response.json([existing]), Response.json(xProfile), Response.json(person), Response.json({}, { status: 403 })
    );
    await assert.rejects(importXContact(client, "alice", { username: "sam_1", pinnedTweet: "Public" }), {
        status: 500, message: /Profile saved/,
    });
    assert.deepEqual(requests.map(r => r.method), ["GET", "PATCH", "GET", "POST"]);
});

const previousFile = "alice/21/x_profile-12345678-1234-1234-1234-123456789abc.png";
const previousUrl = "/api/media/contact-images/" + previousFile;
const avatar = "https://pbs.twimg.com/photo.png";
const imageBytes = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);

test("a stale photo import removes only its staged upload and preserves the active image", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response(imageBytes));
    const { client, requests } = database(
        Response.json([{ ...existing, profile_image_url: previousUrl }]),
        Response.json({ Key: "staged" }), noUpdatedRow(), Response.json([])
    );
    await assert.rejects(importXContact(client, "alice", { username: "sam_1", profileImageUrl: avatar }), { status: 409 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "POST", "PATCH", "DELETE"]);
    const staged = new URL(requests[1].url).pathname.split("contact-images/")[1];
    assert.match(staged, /^alice\/21\/x_profile-[a-f0-9-]{36}\.png$/);
    assert.notEqual(staged, previousFile);
    assert.deepEqual(await requests[3].json(), { prefixes: [staged] });
});

for (const followsProvider of [true, false]) {
    test(`provider photo refresh respects custom selection (follows provider: ${followsProvider})`, async (t) => {
        t.mock.method(globalThis, "fetch", async () => new Response(imageBytes));
        const custom = followsProvider ? previousUrl + "?t=1" : "/api/media/contact-images/alice/21/profile.jpg";
        const { client, requests } = database(
            Response.json([{ ...existing, profile_image_url: previousUrl + "?t=2" }]),
            Response.json({ Key: "staged" }), Response.json(xProfile),
            Response.json({ ...person, custom_profile_image_url: custom }),
            ...(followsProvider ? [Response.json(person)] : []), Response.json([])
        );
        await importXContact(client, "alice", { username: "sam_1", profileImageUrl: avatar });
        const profileUpdate = await requests[2].json();
        assert.match(profileUpdate.profile_image_url, /x_profile-[a-f0-9-]{36}\.png/);
        if (followsProvider) {
            assert.equal((await requests[4].json()).custom_profile_image_url, profileUpdate.profile_image_url);
            assert.equal(new URL(requests[4].url).searchParams.get("custom_profile_image_url"), "eq." + custom);
        } else {
            assert.equal(requests[4].method, "DELETE");
        }
        assert.deepEqual(await requests.at(-1)!.json(), { prefixes: [previousFile] });
    });
}
