import assert from "node:assert/strict";
import test from "node:test";
import { executePeopleTool } from "@/lib/people/tools";
import { parseScreenshotResult } from "@/server/slack/compliments";
import { downloadScreenshot, ScreenshotError } from "@/server/slack/files";
import { dispatchSlackMessage } from "@/server/slack/messages";
import type { SlackMessage } from "@/server/slack/webhook";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
process.env.OPENAI_API_KEY = "test-model";

const message: SlackMessage = {
  teamId: "T1",
  channel: "D1",
  timestamp: "123",
  threadTs: "111",
  text: "Sam moved house",
  files: [],
  eventId: "e1",
  sender: "U1",
};
const file = { mimetype: "image/png", url_private: "https://files.slack.com/a" };
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function mockTransport(mock: typeof test.mock, respond: (request: Request, url: URL) => Response | Promise<Response>) {
  const requests: Request[] = [];
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request.clone());
    const url = new URL(request.url);
    if (url.pathname === "/rest/v1/slack_tokens") {
      return Response.json([{ user_id: "alice", authed_user_id: "U1", bot_token: "fixture-token" }]);
    }
    if (url.hostname === "slack.com") {
      return Response.json({ ok: true, messages: [{ ts: "111", text: "Parent context" }] });
    }
    return respond(request, url);
  });
  return requests;
}

test("screenshot downloads check each destination and never forward authorization on redirects", async (t) => {
  const requests = mockTransport(t.mock, (_, url) =>
    url.hostname === "files.slack.com" ? Response.redirect("https://edge.slack-edge.com/private") : new Response(png),
  );
  const token = async () => "fixture-token";
  await assert.rejects(downloadScreenshot([{ ...file, url_private: "https://outside.invalid/a" }], token));
  assert.equal(requests.length, 0);
  const base64 = await downloadScreenshot([file], token);
  assert.ok(base64.startsWith("data:image/png;base64,"));
  assert.equal(requests[0].headers.get("authorization"), "Bearer fixture-token");
  assert.equal(requests[1].headers.get("authorization"), null);
});

test("non-images and oversized responses are rejected before analysis", async (t) => {
  let attempt = 0;
  mockTransport(t.mock, () =>
    ++attempt === 1
      ? new Response("<html>sign in</html>")
      : new Response(png, { headers: { "content-length": "30000000" } }),
  );
  for (let i = 0; i < 2; i++)
    await assert.rejects(
      downloadScreenshot([file], async () => "token"),
      ScreenshotError,
    );
});

test("screenshot extraction honors explicit names, ignores non-text values and supports legacy fields", () => {
  const content = JSON.stringify({ name: "Mistake", compliments: [null, " ", "Thoughtful!"], platform: "Text" });
  assert.deepEqual(parseScreenshotResult(content, "compliment from Jessie"), {
    name: "Jessie",
    context: "Text",
    compliments: ["Thoughtful!"],
  });
  assert.deepEqual(parseScreenshotResult('{"sender":"Alex","message":"Thanks!"}', ""), {
    name: "Alex",
    context: null,
    compliments: ["Thanks!"],
  });
  assert.throws(() => parseScreenshotResult('{"author":"Sam","compliments":[{},0]}', ""), ScreenshotError);
});

test("other Slack members cannot trigger account access, file downloads or feedback", async (t) => {
  const requests = mockTransport(t.mock, () => Response.error());
  const other = { ...message, sender: "U2" };
  await dispatchSlackMessage(other, "accepted");
  await dispatchSlackMessage({ ...other, channel: "C1", text: "compliment", files: [file] }, "accepted");
  await dispatchSlackMessage(other, "limited");
  assert.equal(requests.length, 3);
  for (const request of requests) {
    const url = new URL(request.url);
    assert.equal(url.pathname, "/rest/v1/slack_tokens");
    assert.equal(url.searchParams.get("team_id"), "eq.T1");
    assert.equal(url.searchParams.get("select"), "user_id,authed_user_id");
  }
});

test("a workspace missing either the Slack installer or Hearth owner grants no access", async (t) => {
  const fixtures = [
    { user_id: "alice", authed_user_id: null },
    { user_id: null, authed_user_id: message.sender },
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([fixtures.shift()]));
  await dispatchSlackMessage(message, "accepted");
  await dispatchSlackMessage(message, "accepted");
  assert.equal(fetch.mock.callCount(), 2);
});

test("rate-limited messages only receive a warning", async (t) => {
  const requests = mockTransport(t.mock, () => Response.error());
  await dispatchSlackMessage(message, "limited");
  const external = requests.filter((r) => !r.url.startsWith("https://db.invalid/"));
  assert.equal(external.length, 1);
  assert.equal((await external[0].json()).name, "warning");
});

test("screenshot failures clear the pending reaction without exposing model or network details", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const requests = mockTransport(t.mock, (_, url) => {
    if (url.hostname === "files.slack.com") return new Response(png);
    throw new Error("private-provider-data");
  });
  await dispatchSlackMessage({ ...message, text: "compliment from Sam", files: [file] }, "accepted");
  const feedback = await Promise.all(
    requests.filter((r) => r.url.startsWith("https://slack.com/")).map((r) => r.json()),
  );
  assert.deepEqual(
    feedback.map((r) => r.name),
    ["eyes", "x", undefined, "eyes"],
  );
  assert.ok(requests.at(-1)?.url.endsWith("reactions.remove"));
  assert.ok(!JSON.stringify(feedback).includes("private-provider-data"));
  assert.ok(!JSON.stringify(log.mock.calls).includes("private-provider-data"));
});

test("ambiguous names and malformed model tool arguments never create a note", async (t) => {
  const requests = mockTransport(t.mock, () =>
    Response.json([
      { id: 1, name: "Sam A" },
      { id: 2, name: "Sam B" },
    ]),
  );
  const params = { userId: "alice", text: "test" };
  const malformed = await executePeopleTool(params, "add_note_about_person", "{");
  assert.equal(malformed.success, false);
  assert.equal(requests.length, 0);
  const result = await executePeopleTool(
    params,
    "add_note_about_person",
    '{"person_identifier":"Sam","note":"Mornings"}',
  );
  assert.equal(result.success, false);
  assert.match(result.message, /multiple people/);
  assert.ok(requests.every((r) => r.method === "GET" && new URL(r.url).searchParams.get("user_id") === "eq.alice"));
});

test("thread context, tool-created note, one embedding and reply retain the correct user and timestamps", async (t) => {
  let prompts = 0;
  const requests = mockTransport(t.mock, async (request, url) => {
    if (url.pathname === "/rest/v1/people") return Response.json([{ id: 7, name: "Sam", user_id: "alice" }]);
    if (url.pathname === "/rest/v1/people_notes") {
      return request.method === "POST"
        ? Response.json({ id: 9, ...(await request.json()) })
        : new Response(null, { status: 204 });
    }
    if (url.pathname === "/v1/embeddings") return Response.json({ data: [{ embedding: [1, 2] }] });
    if (url.pathname === "/v1/chat/completions") {
      const tool = {
        id: "call-1",
        type: "function",
        function: {
          name: "add_note_about_person",
          arguments: JSON.stringify({ person_identifier: "Sam", note: message.text }),
        },
      };
      return Response.json({
        choices: [
          ++prompts === 1
            ? { finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [tool] } }
            : { finish_reason: "stop", message: { role: "assistant", content: "Saved." } },
        ],
      });
    }
    throw new Error("Unexpected fixture request");
  });
  await dispatchSlackMessage(message, "accepted");
  const first = requests.find((r) => r.url.endsWith("/chat/completions"))!;
  assert.match(await first.text(), /Parent context/);
  const notes = requests.filter((r) => r.url.includes("/rest/v1/people_notes"));
  assert.equal(notes.length, 2);
  assert.deepEqual(await notes[0].json(), {
    user_id: "alice",
    people_id: 7,
    note: message.text,
    source_type: "slack",
    source_message_ts: "123",
    source_channel: "D1",
  });
  assert.equal(notes[1].method, "PATCH");
  assert.equal(new URL(notes[1].url).searchParams.get("user_id"), "eq.alice");
  const response = await requests.find((r) => r.url.endsWith("chat.postMessage"))!.json();
  assert.equal(response.thread_ts, "111");
  assert.equal(response.text, "Saved.");
});

test("a screenshot stores its compliments together and escapes mentions in the confirmation", async (t) => {
  const requests = mockTransport(t.mock, (_, url) => {
    if (url.hostname === "files.slack.com") return new Response(png);
    if (url.pathname === "/v1/chat/completions") {
      const content = JSON.stringify({ personName: "Sam", compliments: ["Well done!", "<!channel>"] });
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (url.pathname === "/rest/v1/people") return Response.json([{ id: 7, name: "Sam" }]);
    if (url.pathname === "/rest/v1/people_compliments") return new Response(null, { status: 201 });
    throw new Error("Unexpected fixture request");
  });
  await dispatchSlackMessage({ ...message, text: "compliment verbatim", files: [file] }, "accepted");
  const rows = await requests.find((r) => r.url.includes("/rest/v1/people_compliments"))!.json();
  assert.deepEqual(
    rows,
    ["Well done!", "<!channel>"].map((compliment) => ({
      user_id: "alice",
      people_id: 7,
      compliment,
      context: null,
    })),
  );
  const reply = await requests.find((r) => r.url.endsWith("chat.postMessage"))!.json();
  assert.equal(reply.thread_ts, message.timestamp);
  assert.match(reply.text, /verbatim/);
  assert.match(reply.text, /&lt;!channel&gt;/);
});
