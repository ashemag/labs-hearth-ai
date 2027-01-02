import assert from "node:assert/strict";
import test from "node:test";
import { reviewableSuggestions, unmatchedGuests } from "@/features/settings/calendar";
import type { MatchSuggestion } from "@/features/settings/types";

const guest = { attendee_email: "guest@example.com", attendee_name: "Guest", event_count: 3 };

test("calendar guests exclude the owner's addresses during profile updates", () => {
    const owner = { ...guest, attendee_email: "ME@example.com" };
    assert.deepEqual(unmatchedGuests([owner, guest], [" me@example.com "]), [guest]);
});

test("accept all has one valid suggestion per visible guest using their calendar details", () => {
    const suggestion: MatchSuggestion = {
        ...guest, action: "create", suggested_name: "Guest", confidence: "high", reason: "",
    };
    const reviewable = reviewableSuggestions([guest], [
        { ...suggestion, attendee_email: "missing@example.com" },
        { ...suggestion, action: "match", matched_contact_id: -1 },
        { ...suggestion, suggested_name: " " },
        { ...suggestion, attendee_email: "GUEST@example.com", attendee_name: "Wrong Name" },
        { ...suggestion, action: "me" },
    ]);
    assert.deepEqual(reviewable, [suggestion]);
});
