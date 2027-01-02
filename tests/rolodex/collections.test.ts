import assert from "node:assert/strict";
import test from "node:test";
import { readContacts } from "@/features/rolodex/collections";
import { RequestError } from "@/lib/request";

const firstPage = Array.from({ length: 500 }, (_, id) => ({ id }));

test("pagination includes later contacts and deduplicates overlapping page boundaries", async (t) => {
    const controller = new AbortController();
    const offsets: number[] = [];
    t.mock.method(global, "fetch", async (url: string, init: RequestInit) => {
        const params = new URL(url, "https://example.test").searchParams;
        assert.equal(init.signal, controller.signal);
        assert.equal(params.get("limit"), "500");
        const offset = Number(params.get("offset"));
        offsets.push(offset);
        return Response.json({ contacts: offset ? [{ id: 499 }, { id: 500 }] : firstPage });
    });
    const contacts = await readContacts(controller.signal);
    assert.deepEqual(offsets, [0, 500]);
    assert.equal(contacts.length, 501);
    assert.equal(contacts.at(-1)?.id, 500);
});

test("a failed page never returns a partial address book", async (t) => {
    let calls = 0;
    t.mock.method(global, "fetch", async () => ++calls === 1
        ? Response.json({ contacts: firstPage })
        : Response.json({ error: "Please retry" }, { status: 503 }));
    await assert.rejects(readContacts(new AbortController().signal),
        (error) => error instanceof RequestError && error.status === 503 && error.message === "Please retry");
});

test("cancelling a long refresh prevents the next request", async (t) => {
    const controller = new AbortController();
    const fetch = t.mock.method(global, "fetch", async () => {
        controller.abort();
        return Response.json({ contacts: firstPage });
    });
    await assert.rejects(readContacts(controller.signal), { name: "AbortError" });
    assert.equal(fetch.mock.callCount(), 1);
});
