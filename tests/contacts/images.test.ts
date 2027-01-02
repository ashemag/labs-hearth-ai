import assert from "node:assert/strict";
import test from "node:test";
import { downloadAndStoreContactProfileImage, MAX_IMAGE_BYTES, providerImageUrl } from "@/lib/profile-image-import";
import { removeContactProfileImage, uploadContactProfileImage } from "@/server/rolodex/contacts";
import { database, noUpdatedRow, person } from "../support/database";

const png = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+3nKe2AAAAABJRU5ErkJggg==", "base64"));

test("extension image requests are restricted to the expected provider CDN", async (t) => {
    for (const invalid of [
        "http://pbs.twimg.com/photo", "https://pbs.twimg.com.example.org/photo",
        "https://evil.example@pbs.twimg.com/photo", "https://media.licdn.com/photo", "file:///photo",
    ]) {
        assert.equal(providerImageUrl(invalid, "x"), null);
    }
    const { client, requests } = database();
    const getImage = t.mock.method(globalThis, "fetch", async (_input: string, init?: RequestInit) => {
        assert.equal(init?.redirect, "error");
        return new Response(png, { headers: { "Content-Length": String(MAX_IMAGE_BYTES + 1) } });
    });
    const url = await downloadAndStoreContactProfileImage(client, "alice", 21, "https://media.licdn.com/photo", "linkedin");
    assert.equal(url, null);
    assert.equal(getImage.mock.callCount(), 1);
    assert.equal(requests.length, 0);
});

test("an image type mismatch is rejected before any storage or database operation", async () => {
    const { client, requests } = database();
    const file = new File([png], "photo.jpg", { type: "image/jpeg" });
    await assert.rejects(uploadContactProfileImage(client, "alice", { contactId: 21, file }), { status: 400 });
    assert.equal(requests.length, 0);
});

test("an upload racing a newer edit cleans up only its own file", async () => {
    const { client, requests } = database(
        Response.json([person]), Response.json({ Key: "unused" }), noUpdatedRow(), Response.json([])
    );
    const file = new File([png], "photo.untrusted", { type: "image/png" });
    await assert.rejects(uploadContactProfileImage(client, "alice", { contactId: 21, file }), { status: 409 });
    assert.deepEqual(requests.map(r => r.method), ["GET", "POST", "PATCH", "DELETE"]);
    const uploaded = new URL(requests[1].url).pathname.split("contact-images/")[1];
    assert.match(uploaded, /^alice\/21\/profile-[\da-f-]+\.png$/);
    const update = new URL(requests[2].url).searchParams;
    assert.equal(update.get("user_id"), "eq.alice");
    assert.equal(update.get("custom_profile_image_url"), "is.null");
    assert.deepEqual(await requests[3].json(), { prefixes: [uploaded] });
});

test("removing a custom photo does not delete a social profile's own image", async () => {
    const { client, requests } = database(
        Response.json([{ ...person, custom_profile_image_url: "/api/media/contact-images/alice/21/x_profile.jpg" }]),
        Response.json({ id: 21 })
    );
    await removeContactProfileImage(client, "alice", 21);
    assert.deepEqual(requests.map(r => r.method), ["GET", "PATCH"]);
});
