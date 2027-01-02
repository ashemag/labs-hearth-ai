import assert from "node:assert/strict";
import test from "node:test";
import { buildBoostFeed } from "@/features/rolodex/boost";
import { getVisibleContacts } from "@/features/rolodex/grouping";
import { createMentionParser } from "@/features/rolodex/mentions";
import { indexContacts, searchContacts } from "@/features/rolodex/search";
import { extendSelection, toggleSelection } from "@/features/rolodex/selection";
import { toContact } from "@/server/rolodex/contacts/read";

const contact = (id: number) => toContact({ id, name: "Zoë García " + id, created_at: "2026-02-01" });

test("keyboard search previews eight results but keeps every matching ID for a new list", () => {
    const people = Array.from({ length: 12 }, (_, i) => contact(i + 1));
    const index = indexContacts([...people, { ...contact(13), name: "Jess" }]);
    const matches = searchContacts(index, "ZoeGarcia");
    assert.deepEqual(matches.results, people.slice(0, 8));
    assert.deepEqual(matches.matchedContactIds, people.map(({ id }) => id));
    assert.deepEqual(searchContacts(index, "Q: Zoe"), { results: [], matchedContactIds: [] });
});

test("the curated view excludes hidden people and contacts without notes", () => {
    const note = { id: 1, note: "hello", source_type: null, created_at: "2026-02-02", calendar_event_id: null };
    const visible = { ...contact(1), notes: [note] };
    const hidden = { ...contact(2), notes: [note], hidden: true };
    const input = { contacts: [visible, hidden, contact(3)], lists: [], hiddenListIds: new Set<number>() };
    assert.deepEqual(getVisibleContacts({ ...input, activeList: "curated", showHiddenContacts: false }), [visible]);
    assert.deepEqual(getVisibleContacts({ ...input, activeList: "curated", showHiddenContacts: true }), [visible, hidden]);
});

test("mention rendering recognizes legacy names, punctuation and explicit ID overrides", () => {
    const parse = createMentionParser([{ id: 1, name: "Sam" }, { id: 2, name: "Sam (J.)" }]);
    const expected = ["Hi ", { name: "Sam (J.)", id: 2 }, " and ", { name: "Sam", id: 42 }, "!"];
    assert.deepEqual(parse("Hi @Sam (J.) and @[Sam](42)!"), expected);
    assert.deepEqual(parse("@Samantha"), ["@Samantha"]);
    assert.deepEqual(parse("Hi @Sam (J.) and @[Sam](42)!"), expected);
    assert.deepEqual(createMentionParser([])("@[Dee](3)"), [{ name: "Dee", id: 3 }]);
});

test("reverse ranges are inclusive and a missing anchor never selects unrelated rows", () => {
    const selection = new Set([40]);
    const order = [10, 20, 30, 40];
    assert.deepEqual(extendSelection(selection, 20, order), new Set([20, 30, 40]));
    assert.deepEqual(extendSelection(selection, 30, order.slice(0, 3)), new Set([30]));
    assert.deepEqual(toggleSelection(selection, 40), new Set());
    assert.deepEqual(selection, new Set([40]));
});

test("Boost merges linked and standalone quotes in creation order without mutating contacts", () => {
    const quote = { id: 1, compliment: "Hi", created_at: "2026-01-01", received_at: null, context: null };
    const person = { ...contact(2), compliments: [quote] };
    const feed = buildBoostFeed([person], [{ ...quote, id: 2, created_at: "2026-01-02", source_name: "Lee", image_url: null }]);
    assert.deepEqual(feed.map((item) => [item.contactId, item.sourceName]), [[null, "Lee"], [2, person.name]]);
    assert.deepEqual(person.compliments, [quote]);
});

test("non-Latin names can be found and punctuation cannot match everyone", () => {
    const people = indexContacts([contact(1), { ...contact(2), name: "李明" }]);
    assert.deepEqual(searchContacts(people, "李").matchedContactIds, [2]);
    assert.deepEqual(searchContacts(people, "!!!").matchedContactIds, []);
    assert.equal(searchContacts(people, "").matchedContactIds.length, 2);
});

test("the screenshot form accepts unnamed quotes and ignores non-text model output", async () => {
    const { parseComplimentImage } = await import("@/server/rolodex/ai/compliment-image");
    const content = JSON.stringify({ personName: {}, compliments: ["Kind", 3, {}], source: "Email" });
    assert.deepEqual(parseComplimentImage(content), { personName: null, compliments: ["Kind"], context: "Email" });
    assert.throws(() => parseComplimentImage("unreadable"));
});
