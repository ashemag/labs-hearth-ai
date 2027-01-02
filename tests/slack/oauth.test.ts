import assert from "node:assert/strict";
import test from "node:test";
import { createOAuthState } from "@/lib/oauth-state";
import { createMessageClient } from "@/lib/slack/api";
import { getValidSlackToken } from "@/lib/slack/token-manager";
import { createAdminClient } from "@/lib/supabase/admin";
import { GET } from "@/server/slack/callback";
import { listSlackWorkspaces } from "@/server/slack/workspaces";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";
process.env.SLACK_CLIENT_ID = "client-test";
process.env.SLACK_SECRET = "secret-test";
process.env.OAUTH_STATE_SECRET = "state-test";

function mockHttp(mock: typeof test.mock, respond: (request: Request, url: URL) => Response | Promise<Response>) {
  const requests: Request[] = [];
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    return respond(request, new URL(request.url));
  });
  return requests;
}

const callback = (query: string) => GET(new Request(`https://app.invalid/api/slack/oauth/callback?${query}`));

test("denials, missing codes and wrong-provider states never exchange an OAuth code", async (t) => {
  const requests = mockHttp(t.mock, () => Response.error());
  for (const [query, reason] of [
    ["error=access_denied", "access_denied"],
    ["", "missing_code"],
    ["code=x", "invalid_state"],
    [`code=x&state=${createOAuthState("alice", "google")}`, "invalid_state"],
  ]) {
    const response = await callback(query);
    assert.equal(response.headers.get("location"), `https://app.invalid/slack/error?reason=${reason}`);
  }
  assert.equal(requests.length, 0);
});

test("OAuth never installs or overwrites a connection without the Slack installer ID", async (t) => {
  const requests = mockHttp(t.mock, () => Response.json({ ok: true, team: { id: "T1" }, access_token: "token" }));
  const response = await callback(`code=x&state=${createOAuthState("alice", "slack")}`);
  assert.equal(response.headers.get("location"), "https://app.invalid/slack/error?reason=api_error");
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0].url).hostname, "slack.com");
});

test("installation uses the signed account and supports tokens without rotation or expiry", async (t) => {
  const requests = mockHttp(t.mock, (request, url) => {
    if (url.hostname === "slack.com") {
      return Response.json({ ok: true, team: { id: "T1" }, authed_user: { id: "U1" }, access_token: " token " });
    }
    return new Response(null, { status: 201 });
  });
  const response = await callback(`code=x&state=${createOAuthState("alice", "slack")}`);
  assert.equal(response.headers.get("location"), "https://app.invalid/slack/success");
  assert.equal(requests.length, 2);
  const [exchange, insert] = requests;
  assert.equal(exchange.redirect, "error");
  assert.equal(new URLSearchParams(await exchange.text()).get("code"), "x");
  assert.equal(new URL(insert.url).searchParams.has("on_conflict"), false);
  const row = await insert.json();
  assert.equal(row.user_id, "alice");
  assert.equal(row.authed_user_id, "U1");
  assert.equal(row.team_id, "T1");
  assert.equal(row.bot_token, "token");
  assert.equal(row.expires_at, null);
  assert.equal(row.refresh_token, null);
});

test("legacy workspaces missing an installer require reconnection even with all scopes", async (t) => {
  let scope = "";
  const requests = mockHttp(t.mock, () =>
    Response.json([
      { id: 1, scope, authed_user_id: null },
      { id: 2, scope, authed_user_id: "U1" },
    ]),
  );
  const db = createAdminClient();
  const [unscoped] = await listSlackWorkspaces(db, "alice");
  scope = unscoped.missing_scopes.join(",");
  const [legacy, connected] = await listSlackWorkspaces(db, "alice");
  assert.equal(legacy.connection_status, "needs_reauthorization");
  assert.deepEqual(legacy.missing_scopes, []);
  assert.equal(connected.connection_status, "connected");
  assert.ok(!("authed_user_id" in connected));
  assert.ok(requests.every((r) => new URL(r.url).searchParams.get("user_id") === "eq.alice"));
});

test("concurrent expiry checks share a single rotation and condition the write on the original version", async (t) => {
  const requests = mockHttp(t.mock, (request, url) => {
    if (url.hostname === "slack.com") return Response.json({ ok: true, access_token: "fresh", refresh_token: "next" });
    if (request.method === "PATCH") return Response.json([{ team_id: "T" }]);
    return Response.json([
      { bot_token: "stale", refresh_token: "previous", expires_at: "2020-01-01", updated_at: "revision" },
    ]);
  });
  const values = await Promise.all([getValidSlackToken("T"), getValidSlackToken("T")]);
  assert.deepEqual(values, ["fresh", "fresh"]);
  assert.equal(requests.filter((r) => r.url.includes("/oauth.v2.access")).length, 1);
  const writes = requests.filter((r) => r.method === "PATCH");
  assert.equal(writes.length, 1);
  const query = new URL(writes[0].url).searchParams;
  assert.equal(query.get("updated_at"), "eq.revision");
  assert.equal(query.get("team_id"), "eq.T");
  assert.equal((await writes[0].json()).refresh_token, "next");
});

test("an expired API response rotates once, retries once, then reuses the new token for feedback", async (t) => {
  const requests = mockHttp(t.mock, (request, url) => {
    if (url.hostname === "db.invalid") {
      if (request.method === "PATCH") return Response.json([{ team_id: "T" }]);
      return Response.json([{ bot_token: "rejected", refresh_token: "refresh", updated_at: "v1" }]);
    }
    if (url.pathname.endsWith("oauth.v2.access")) return Response.json({ ok: true, access_token: "new" });
    return request.headers.get("authorization") === "Bearer rejected"
      ? Response.json({ ok: false, error: "token_expired" })
      : Response.json({ ok: true });
  });
  const client = createMessageClient("T", "D1", "ts");
  await client.addReaction("eyes");
  await client.reply("done");
  const calls = requests.filter((r) => /reactions.add|chat.postMessage/.test(r.url));
  assert.deepEqual(
    calls.map((r) => r.headers.get("authorization")),
    ["Bearer rejected", "Bearer new", "Bearer new"],
  );
  assert.equal((await calls[2].json()).thread_ts, "ts");
});

test("a workspace can only be reauthorized by the same Hearth account", async (t) => {
  let sameAccount = false;
  const requests = mockHttp(t.mock, (request, url) => {
    if (url.hostname === "slack.com") {
      return Response.json({ ok: true, team: { id: "T1" }, authed_user: { id: "U1" }, access_token: "fresh" });
    }
    if (request.method === "POST") return Response.json({ code: "23505" }, { status: 409 });
    return Response.json(sameAccount ? [{ id: 9 }] : []);
  });
  const install = () => callback("code=x&state=" + createOAuthState("alice", "slack"));
  const denied = await install();
  assert.equal(denied.headers.get("location"), "https://app.invalid/slack/error?reason=workspace_linked");
  sameAccount = true;
  const allowed = await install();
  assert.equal(allowed.headers.get("location"), "https://app.invalid/slack/success");
  for (const request of requests.filter((r) => r.method === "PATCH")) {
    const query = new URL(request.url).searchParams;
    assert.equal(query.get("user_id"), "eq.alice");
    assert.equal(query.get("team_id"), "eq.T1");
    assert.ok(!("user_id" in await request.json()));
  }
});
