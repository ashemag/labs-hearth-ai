import assert from "node:assert/strict";
import test from "node:test";
import { editDraft, insertMention, mentionAt, readDraft, serializeDraft } from "@/features/rolodex/profile/mentions";

test("editing a saved note shows names without losing the original IDs or matching an email", () => {
    const note = "Ask @[Alex](12) and @[Alex](34) about hello@Alex.com\nSee @[Ann Lee](56) too.";
    const draft = readDraft(note);
    assert.equal(draft.text, "Ask @Alex and @Alex about hello@Alex.com\nSee @Ann Lee too.");
    assert.equal(serializeDraft(draft), note);
    assert.equal(mentionAt("hello@Alex", 10), null);
    assert.equal(mentionAt("Go @Zoë", 7)?.query, "zoë");
    assert.equal(mentionAt("Hi @", 4)?.query, "");
});

test("inserting a selected name at the cursor preserves the suffix and other mentions", () => {
    const draft = readDraft("Hi @zo and @[Zoë](10)");
    const match = mentionAt(draft.text, 6);
    assert.ok(match);
    const inserted = insertMention(draft, match, { name: "Zoë", id: 12 });
    assert.equal(inserted.cursor, 7);
    assert.equal(serializeDraft(inserted.draft), "Hi @[Zoë](12) and @[Zoë](10)");
});

test("only selected ranges become mentions, even with duplicate names or special characters", () => {
    const draft = readDraft("@A+B @a");
    const result = insertMention(draft, { start: 5, end: 7 }, { name: "A+B", id: 23 });
    assert.equal(serializeDraft(result.draft), "@A+B @[A+B](23)");
    const prefixed = editDraft(result.draft, "🙂 " + result.draft.text, 3);
    assert.equal(serializeDraft(prefixed), "🙂 @A+B @[A+B](23)");
    const renamed = editDraft(prefixed, "🙂 @A+B @A-B ", 11);
    assert.equal(serializeDraft(renamed), "🙂 @A+B @A-B");
});

test("deleting one of two identical names preserves the right contact", () => {
    const draft = readDraft("@[Alex](1) @[Alex](2)");
    assert.equal(serializeDraft(editDraft(draft, "@Alex", 0)), "@[Alex](2)");
    assert.equal(serializeDraft(editDraft(draft, "@Alex", 5)), "@[Alex](1)");
});
