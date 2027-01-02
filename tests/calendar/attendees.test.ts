import assert from "node:assert/strict";
import test from "node:test";
import { exactEmail, groupAttendees } from "@/server/google-calendar/attendees";
import { parseSuggestions } from "@/server/google-calendar/suggestions";
import { createContactForAttendee } from "@/server/google-calendar/linking";
import { matchCalendarEventsForEmail } from "@/server/google-calendar/match-email";
import { database } from "../support/database";

const event = (attendee_email: string, attendee_name: string | null, event_title = "Hello") => ({
    attendee_email, attendee_name, event_title, event_start: "2026-01-01",
});
const attendees = groupAttendees([
    event("a@test.com", null), event("A@TEST.COM", "Ava"), event("b@test.com", "Bo"),
    event("me@test.com", "Owner"),
], [" Me@Test.com "]);

test("event grouping ignores linked emails, deduplicates titles and recovers missing names", () => {
    assert.equal(attendees.length, 2);
    assert.deepEqual(attendees[0], {
        attendee_email: "a@test.com", attendee_name: "Ava", event_count: 2, latest_event: "2026-01-01", titles: ["Hello"],
    });
    const events = Array.from({ length: 9 }, (_, i) => event("a@test.com", "Ava", String(i)));
    assert.deepEqual(groupAttendees(events, [])[0].titles, ["0", "1", "2", "3", "4"]);
});

test("addresses containing wildcard characters match only the same email", () => {
    const pattern = new RegExp(exactEmail("A+B_%*@domain.test"), "i");
    assert.ok(pattern.test("a+b_%*@domain.test"));
    assert.ok(!pattern.test("a+b_%Jane@domain.test"));
    assert.ok(!pattern.test("other@domain.test"));
});

test("calendar suggestions cannot invent contacts, attendees, actions, counts or duplicate matches", () => {
    const row = { attendee_email: "A@test.com", action: "match", matched_contact_id: 7, matched_contact_name: "Invented", event_count: 40 };
    const rows = [
        null, {}, { ...row, action: "toString" }, { ...row, matched_contact_id: 93 },
        { ...row, attendee_email: "fake@test.com" }, { attendee_email: "b@test.com", action: "create", confidence: "medium" },
        row, row,
    ];
    const result = parseSuggestions(JSON.stringify(rows), attendees, [{ id: 7, name: "Ava" }]);
    assert.equal(result.length, 2);
    assert.equal(result[0].matched_contact_name, "Ava");
    assert.equal(result[0].event_count, 2);
    assert.equal(result[0].confidence, "low");
    assert.equal(result[1].suggested_name, "Bo");
    assert.deepEqual(parseSuggestions("partial output", attendees, []), []);
});

test("deleting an email cancels queued matching without restoring it", async () => {
    const { client, requests } = database(Response.json([]));
    await matchCalendarEventsForEmail(client, "owner", 12, { id: 5, value: "a@test.com" });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "GET");
    const query = new URL(requests[0].url).searchParams;
    assert.equal(query.get("id"), "eq.5");
    assert.equal(query.get("user_id"), "eq.owner");
    assert.equal(query.get("people_id"), "eq.12");
});

test("creating a contact from an already saved address is a conflict, without additional writes", async () => {
    const { client, requests } = database(Response.json([{ people_id: 7 }]));
    await assert.rejects(createContactForAttendee(client, "owner", { name: "Ava", attendeeEmail: "a@test.com" }), { status: 409 });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "GET");
});
