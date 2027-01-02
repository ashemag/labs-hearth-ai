import assert from "node:assert/strict";
import test from "node:test";
import { applyStageMove, resolveActiveList, upsertList } from "@/features/rolodex/lists";
import { getFunnelProgress, getXUsername, parsePeople, withMember, withoutMember, withStage } from "@/features/rolodex/funnel";
import type { RolodexList } from "@/features/rolodex/types";
import { parseListStages } from "@/server/rolodex/lists";

const funnel: RolodexList = {
    id: 1,
    name: "January curiosity chats",
    color: "#000",
    emoji: null,
    pinned: true,
    member_count: 5,
    member_ids: [1, 2, 3, 4, 5],
    stages: [
        { id: 10, name: "Reached Out", target: 20 },
        { id: 11, name: "Meeting Scheduled", target: null },
        { id: 12, name: "Chatted", target: 5 },
    ],
    member_stages: { 1: 10, 2: 10, 3: 11, 4: 12 },
};

test("a stage counts everyone who got at least that far, and who is there now", () => {
    assert.deepEqual(
        getFunnelProgress(funnel).map(({ name, current, reached }) => [name, current, reached]),
        [["Reached Out", 2, 4], ["Meeting Scheduled", 1, 2], ["Chatted", 1, 1]]
    );
});

test("member changes keep the counts right and can be applied twice", () => {
    const added = withMember(withMember(funnel, 6), 6);
    assert.equal(added.member_count, 6);
    const removed = withoutMember(withoutMember(funnel, 4), 4);
    assert.equal(removed.member_count, 4);
    assert.equal(removed.member_stages[4], undefined);
    assert.equal(withStage(funnel, 5, 12).member_stages[5], 12);
    assert.equal(withStage(funnel, 1, null).member_stages[1], undefined);
    assert.equal(funnel.member_stages[1], 10);
});

test("pasted text is read as profiles and names", () => {
    const texts = (input: string) => parsePeople(input).map(({ kind, text }) => `${kind}:${text}`);
    assert.deepEqual(texts("https://x.com/mayar?s=21 @tomokae\ntwitter.com/leo"), [
        "profile:https://x.com/mayar?s=21", "profile:@tomokae", "profile:twitter.com/leo",
    ]);
    assert.deepEqual(texts("Maya Ruiz,  Leo   Wise,"), ["name:Maya Ruiz", "name:Leo Wise"]);
    assert.deepEqual(texts("Maya (https://x.com/mayar)"), ["profile:https://x.com/mayar"]);
    assert.deepEqual(texts("@Mayar, x.com/mayar"), ["profile:@Mayar"]);
    assert.deepEqual(texts("https://www.linkedin.com/in/maya-ruiz/"), ["profile:https://www.linkedin.com/in/maya-ruiz/"]);
    assert.deepEqual(texts("maya@example.com"), ["name:maya@example.com"]);
    assert.deepEqual(texts("netflix.com/maya"), ["name:netflix.com/maya"]);
    assert.deepEqual(texts("  "), []);
});

test("usernames come from handles and X addresses only", () => {
    assert.equal(getXUsername("https://mobile.x.com/MayaR/status/1"), "mayar");
    assert.equal(getXUsername("@MayaR"), "mayar");
    assert.equal(getXUsername("linkedin.com/in/mayar"), null);
    assert.equal(getXUsername("netflix.com/mayar"), null);
    assert.equal(getXUsername("https://x.com/home"), null);
    assert.equal(getXUsername("Maya"), null);
});

test("stages from a request are checked and trimmed", () => {
    assert.equal(parseListStages(undefined), undefined);
    assert.deepEqual(parseListStages([{ id: 3, name: " Chatted ", target: 5 }, { name: "New" }]), [
        { id: 3, name: "Chatted", target: 5 }, { name: "New", target: null },
    ]);
    for (const invalid of [[], "x", [{ name: " " }], [null], [{ name: "A", target: 0 }], [{ name: "A", target: 1.5 }],
        [{ id: "1", name: "A" }], [{ id: 1, name: "A" }, { id: 1, name: "B" }]]) {
        assert.throws(() => parseListStages(invalid), { status: 400 });
    }
});

test("a live insert followed by its HTTP response leaves one sorted, complete list", () => {
    const saved = { ...funnel, name: "A" };
    const other = { ...funnel, id: 22, name: "B" };
    const first = upsertList([other], { ...saved, stages: [] });
    assert.deepEqual(upsertList(first, saved), [saved, other]);
    assert.deepEqual(first[0].stages, []);
});

test("a missing default or deleted selection falls back to Curated", () => {
    assert.equal(resolveActiveList([funnel], null), "curated");
    assert.equal(resolveActiveList([funnel], 1), 1);
    assert.equal(resolveActiveList([], 1), "curated");
    assert.equal(resolveActiveList([funnel], "all"), "all");
});

test("queued stage changes preserve later moves when an earlier save fails", () => {
    const first = { listId: 1, ids: [1, 2], stageId: 11 };
    const second = { listId: 1, ids: [2, 3], stageId: 12 };
    const both = [first, second].reduce(applyStageMove, [funnel]);
    assert.deepEqual(both[0].member_stages, { 1: 11, 2: 12, 3: 12, 4: 12 });
    const afterFailure = applyStageMove([funnel], second);
    assert.deepEqual(afterFailure[0].member_stages, { 1: 10, 2: 12, 3: 12, 4: 12 });
    assert.deepEqual(funnel.member_stages, { 1: 10, 2: 10, 3: 11, 4: 12 });
});

test("a late move cannot restore deleted members, stages or lists", () => {
    const move = { listId: 1, ids: [1, 2], stageId: 11 };
    const afterRemoval = applyStageMove([withoutMember(funnel, 1)], move);
    assert.deepEqual(afterRemoval[0].member_stages, { 2: 11, 3: 11, 4: 12 });
    assert.equal(applyStageMove([funnel], { ...move, stageId: 99 })[0], funnel);
    assert.deepEqual(applyStageMove([], move), []);
    assert.deepEqual(applyStageMove([funnel], { ...move, stageId: null })[0].member_stages, { 3: 11, 4: 12 });
});
