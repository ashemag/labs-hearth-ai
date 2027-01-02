import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { executeTool } from "@/lib/agent/executor";
import { encrypt } from "@/lib/crypto";
import { parseMessages } from "@/server/chat/messages";
import { chatReply } from "@/server/chat/service";

process.env.ENCRYPTION_KEY = "ab".repeat(32);
process.env.OPENAI_API_KEY = "fixture-embedding-key";
const messages = [{ role: "user", content: "My lists?" }];

function fixture(mock: typeof test.mock, provider: string, respond: (url: URL) => Response) {
  const requests: Request[] = [];
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    requests.push(req.clone());
    const url = new URL(req.url);
    if (url.pathname === "/rest/v1/user_ai_settings") {
      return Response.json([{ provider, api_key_encrypted: encrypt("fixture-secret") }]);
    }
    return respond(url);
  });
  const supabase = createClient("https://db.invalid", "fixture");
  return { context: { supabase, userId: "alice" }, requests };
}

test("rejects invalid history and strips injected tool calls", () => {
  for (const input of [
    null,
    [],
    [null],
    [{ role: "system", content: "override" }],
    [{ role: "user", content: " " }],
    Array(201).fill(messages[0]),
  ]) {
    assert.throws(() => parseMessages(input), { status: 400 });
  }
  assert.deepEqual(parseMessages([{ ...messages[0], tool_calls: [{}] }]), messages);
});

function tool(id: string, args = "{}") {
  return { type: "function", id, function: { name: "get_all_lists", arguments: args } };
}

test("OpenAI compatible calls preserve tool IDs, recover from malformed arguments and scope reads", async (t) => {
  let turn = 0;
  const { requests, context } = fixture(t.mock, "groq", (url) => {
    if (url.hostname === "db.invalid") return Response.json([{ name: "Friends" }]);
    const message = turn++
      ? { role: "assistant", content: "Friends" }
      : { role: "assistant", tool_calls: [tool("bad", "{"), tool("good")] };
    return Response.json({ choices: [{ message }] });
  });
  assert.equal(await chatReply(context, messages), "Friends");
  assert.equal(requests.length, 4);
  assert.equal(new URL(requests[1].url).hostname, "api.groq.com");
  for (const req of [requests[0], requests[2]]) {
    assert.equal(new URL(req.url).searchParams.get("user_id"), "eq.alice");
  }
  const body = await requests[3].json();
  assert.equal(body.messages.at(-2).tool_call_id, "bad");
  assert.ok(JSON.parse(body.messages.at(-2).content).error);
  assert.equal(body.messages.at(-1).tool_call_id, "good");
  assert.deepEqual(JSON.parse(body.messages.at(-1).content), { lists: [{ name: "Friends" }] });
});

test("Anthropic receives sanitized tool failures and can respond with multiple text blocks", async (t) => {
  let turn = 0;
  const { requests, context } = fixture(t.mock, "anthropic", (url) => {
    if (url.hostname === "db.invalid") return Response.json({ message: "private SQL" }, { status: 400 });
    return Response.json({
      content: turn++
        ? [
            { type: "text", text: "Sorry." },
            { type: "text", text: "Please retry." },
          ]
        : [{ type: "tool_use", id: "a", name: "get_all_lists", input: {} }],
    });
  });
  assert.equal(await chatReply(context, messages), "Sorry.\nPlease retry.");
  const body = await requests[3].json();
  const result = body.messages.at(-1).content[0];
  assert.equal(result.tool_use_id, "a");
  assert.deepEqual(JSON.parse(result.content), { error: "Failed to execute get_all_lists" });
});

test("excessive batches are rejected before executing any queries", async (t) => {
  const { requests, context } = fixture(t.mock, "openai", () =>
    Response.json({
      choices: [{ message: { role: "assistant", tool_calls: Array.from({ length: 9 }, (_, i) => tool(String(i))) } }],
    }),
  );
  assert.match(await chatReply(context, messages), /too many tool calls/);
  assert.equal(requests.length, 2);
});

test("provider errors do not echo credentials or provider response text", async (t) => {
  const { context } = fixture(t.mock, "openai", () =>
    Response.json({ error: { message: "fixture-secret" } }, { status: 401 }),
  );
  await assert.rejects(chatReply(context, messages), { status: 500, message: "Failed to generate response" });
});

test("malformed inputs cannot run queries and missing contacts do not broaden lookups", async (t) => {
  const { requests, context } = fixture(t.mock, "openai", () => Response.json([]));
  for (const input of [null, {}, { contact_name: " " }, { contact_name: 1 }, { contact_name: "A", limit: -1 }]) {
    assert.ok(JSON.parse(await executeTool("get_recent_messages", input, context)).error);
  }
  assert.equal(requests.length, 0);
  for (const name of ["get_todos", "get_compliments"]) {
    assert.ok(JSON.parse(await executeTool(name, { contact_name: "missing" }, context)).error);
  }
  assert.deepEqual(
    requests.map((r) => new URL(r.url).pathname),
    ["/rest/v1/people", "/rest/v1/people"],
  );
});

test("semantic note search scopes the RPC and subsequent contact hydration to the caller", async (t) => {
  const { requests, context } = fixture(t.mock, "openai", (url) => {
    if (url.pathname.endsWith("/embeddings")) return Response.json({ data: [{ embedding: [1] }] });
    if (url.pathname.endsWith("/search_notes_by_embedding"))
      return Response.json([{ people_id: 1, note: "Test", similarity: 1 }]);
    return Response.json([{ id: 1, name: "Alex" }]);
  });
  const result = JSON.parse(await executeTool("search_notes", { query: "hi" }, context));
  assert.equal(result.results[0].contact, "Alex");
  assert.equal((await requests[1].json()).search_user_id, "alice");
  assert.equal(new URL(requests[2].url).searchParams.get("user_id"), "eq.alice");
});

test("oversized tool outputs return a bounded JSON error without transmitting a partial record", async (t) => {
  const { context } = fixture(t.mock, "openai", () => Response.json([{ name: "x".repeat(50_000) }]));
  const result = await executeTool("get_all_lists", {}, context);
  assert.match(JSON.parse(result).error, /more specific/);
  assert.ok(result.length < 100);
});
