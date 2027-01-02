import assert from "node:assert/strict";
import test from "node:test";
import { addLocation, appendOnce, formatPhone, suggestLocations, updateContact, websiteHref } from "@/features/rolodex/profile/model";
import { saveField } from "@/features/rolodex/profile/useProfileAction";
import type { Contact } from "@/features/rolodex/types";

const person: Contact = {
    id: 1, name: "Original", hidden: false, created_at: "2026-01-01", last_touchpoint: null,
    custom_profile_image_url: null, custom_bio: null, custom_location: null, website_url: null,
    x_profile: null, linkedin_profile: null, notes: [], calendar_events: [], contact_info: [], touchpoints: [], websites: [], compliments: [],
};

test("a field save uses the server’s normalized value and cannot overwrite other edits", async (t) => {
    const other = { ...person, id: 2 };
    let people = [{ ...person, name: "Updated" }, other];
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        assert.equal(url, "/api/rolodex/update");
        assert.equal(init.method, "PATCH");
        assert.deepEqual(JSON.parse(String(init.body)), { people_id: 1, custom_location: "sf" });
        return Response.json({ person: { ...person, custom_location: "San Francisco" } });
    });
    const save = () => saveField({
        contact: person, update: (change) => { people = updateContact(people, person.id, change); },
    }, "custom_location", "sf");
    await save();
    assert.equal(people[0].custom_location, "San Francisco");
    assert.equal(people[0].name, "Updated");
    assert.equal(people[1], other);
    people[0] = { ...person, custom_location: "New York" };
    await save();
    assert.equal(people[0].custom_location, "New York");
});

test("location suggestions exclude exact matches and keep distinct case-insensitive options", () => {
    const locations = ["Austin", "New York", "York"];
    assert.deepEqual(suggestLocations(locations, "york"), ["New York"]);
    assert.deepEqual(suggestLocations(locations, "  "), []);
    assert.equal(addLocation(locations, "NEW YORK"), locations);
    assert.deepEqual(addLocation(locations, "Berlin"), ["Austin", "Berlin", "New York", "York"]);
});

test("realtime duplicate links are ignored and contact phone formatting stays readable", () => {
    const websites = [{ id: 1, url: "example.com" }];
    assert.equal(appendOnce(websites, { id: 1, url: "example.org" }), websites);
    assert.equal(formatPhone("4155551234"), "+1 (415) 555-1234");
    assert.equal(formatPhone("+44 20 5555 5555"), "+44 20 5555 5555");
});

test("website links preserve web URLs and reject non-web schemes and embedded credentials", () => {
    assert.equal(websiteHref("example.com/team"), "https://example.com/team");
    assert.equal(websiteHref("http://example.com"), "http://example.com/");
    for (const input of ["", "bad link", "mailto:test@example.com", "javascript:void(0)", "https://one:two@example.com"]) {
        assert.equal(websiteHref(input), null);
    }
});
