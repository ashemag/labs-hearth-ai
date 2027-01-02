import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { POST } from "@/server/slack/events";
import { createDeliveryGuard, parseSlackMessage, verifySlackRequest } from "@/server/slack/webhook";

const secret = "slack-test-only";
process.env.SLACK_SIGNING_SECRET = secret;

function signed(body: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  const signature = createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex");
  return new Request("https://hearth.invalid/api/slack/events", {
    method: "POST",
    body,
    headers: { "x-slack-request-timestamp": timestamp, "x-slack-signature": `v0=${signature}` },
  });
}

test("webhook signatures cover the exact bytes and accept at most five minutes of clock skew", () => {
  const body = '{"text": "Café ☕"}';
  const raw = new TextEncoder().encode(body);
  const headers = signed(body, "2000").headers;
  assert.ok(verifySlackRequest(headers, raw, 2_300_000));
  assert.ok(!verifySlackRequest(headers, raw, 2_301_000));
  assert.ok(!verifySlackRequest(headers, raw, 1_699_000));
  assert.ok(!verifySlackRequest(headers, new TextEncoder().encode(body.trim() + " "), 2_000_000));
  assert.ok(!verifySlackRequest(signed(body, "2000oops").headers, raw, 2_000_000));
});

test("malformed signatures fail before parsing, valid challenges echo only the challenge", async () => {
  const request = signed("{");
  request.headers.set("x-slack-signature", "v0=bad");
  assert.equal((await POST(request)).status, 401);
  assert.equal((await POST(signed("{"))).status, 400);
  const challenge = await POST(signed(JSON.stringify({ type: "url_verification", challenge: "ok", token: "private" })));
  assert.deepEqual(await challenge.json(), { challenge: "ok" });
  assert.deepEqual(await (await POST(signed("null"))).json(), { ok: true });
});

const event = { type: "message", channel: "D1", user: "U1", ts: "1.2", text: "<@BOT>   Heard from Sam" };
const envelope = { type: "event_callback", team_id: "A", event };
const message = parseSlackMessage(envelope)!;

test("only human messages in DMs and the people channel or explicit app mentions are queued", () => {
  const parse = (updates: object) => parseSlackMessage({ ...envelope, event: { ...event, ...updates } });
  assert.equal(message.text, "Heard from Sam");
  assert.equal(message.eventId, "D1:1.2");
  for (const changes of [
    { channel: "C-foreign" },
    { user: undefined },
    { user: " ", type: "app_mention" },
    { bot_id: "B" },
    { bot_profile: {} },
    { text: "<@BOT> " },
    { text: [] },
    { subtype: "message_changed" },
    { ts: undefined },
    { type: "reaction_added" },
  ])
    assert.equal(parse(changes), null);
  assert.equal(parseSlackMessage({ ...envelope, team_id: null }), null);
  assert.ok(parse({ channel: "C-foreign", type: "app_mention" }));
  const file = { mimetype: "image/png", url_private: "https://files.slack.com/fixture" };
  assert.deepEqual(parse({ subtype: "file_share", files: [file, null, { mimetype: 1 }] })?.files, [file]);
});

test("retries do not consume quota, other senders and other teams have separate windows", () => {
  const check = createDeliveryGuard();
  assert.equal(check(message, 0), "accepted");
  assert.equal(check(message, 0), "duplicate");
  for (let i = 0; i < 9; i++) assert.equal(check({ ...message, eventId: String(i) }, 0), "accepted");
  assert.equal(check({ ...message, eventId: "tenth" }, 59_999), "limited");
  assert.equal(check({ ...message, eventId: "other", sender: "U2" }, 59_999), "accepted");
  assert.equal(check({ ...message, teamId: "B" }, 59_999), "accepted");
  assert.equal(check({ ...message, eventId: "next" }, 60_000), "accepted");
  assert.equal(check(message, 60_000), "duplicate");
  assert.equal(check(message, 3_600_000), "accepted");
});
