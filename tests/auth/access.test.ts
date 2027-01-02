import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { pageRedirect } from "@/lib/supabase/middleware";
import { createBearerClient } from "@/lib/supabase/server";
import { withUser } from "@/server/api/route";
import { getAccess } from "@/server/auth/access";

const url = "https://supabase.invalid";
const key = "test-anon-key";
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key;

const token = "electron-token";
const user = { id: "user-1", email: "Person@Example.com" };

// Exercise the real Auth and PostgREST clients, intercepting only the transport.
function mockSupabase(mock: typeof test.mock, options: {
  authStatus?: number;
  invited?: boolean;
  paid?: boolean;
  failedLookup?: "allowlist" | "user_payments";
} = {}) {
  const requests: Request[] = [];
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    const path = new URL(request.url).pathname;
    if (path === "/auth/v1/user") {
      return options.authStatus
        ? Response.json({ message: "Auth error" }, { status: options.authStatus })
        : Response.json(user);
    }
    if (options.failedLookup && path === `/rest/v1/${options.failedLookup}`) {
      return Response.json({ message: "Lookup failed" }, { status: 500 });
    }
    if (path === "/rest/v1/allowlist") {
      return Response.json(options.invited === false ? [] : [{ email: user.email }]);
    }
    if (path === "/rest/v1/user_payments") {
      return Response.json(options.paid === false ? [] : [{ status: "completed" }]);
    }
    return Response.json([], { status: 404 });
  });
  return requests;
}

function bearerRequest(authorization = `Bearer ${token}`) {
  return new NextRequest("https://app.invalid/api/rolodex/imessage-sync", {
    headers: { authorization },
  });
}

test("a missing session is anonymous without any account lookups", async (t) => {
  const requests = mockSupabase(t.mock);
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  assert.deepEqual(await getAccess(client), { status: "anonymous" });
  assert.equal(requests.length, 0);
});

for (const [scenario, options, status, httpStatus] of [
  ["invalid session", { authStatus: 401 }, "anonymous", 401],
  ["missing invitation", { invited: false }, "forbidden", 403],
  ["missing payment", { paid: false }, "unpaid", 402],
  ["auth rate limit", { authStatus: 429 }, "unavailable", 503],
  ["allowlist outage", { failedLookup: "allowlist" }, "unavailable", 503],
  ["payment outage", { failedLookup: "user_payments" }, "unavailable", 503],
] as const) {
  test(`${scenario} blocks the handler with HTTP ${httpStatus}`, async (t) => {
    mockSupabase(t.mock, options);
    if ("failedLookup" in options) t.mock.method(console, "error", () => {});
    const access = await getAccess(createBearerClient(token), { token });
    assert.equal(access.status, status);

    const route = withUser(async () => assert.fail("handler ran"), { allowBearer: true });
    const response = await route(bearerRequest(), { params: Promise.resolve({}) });
    assert.equal(response.status, httpStatus);
  });
}

for (const invited of [true, false]) {
  test(`checkout checks the invitation and skips payment (invited = ${invited})`, async (t) => {
    const requests = mockSupabase(t.mock, { invited, paid: false });
    const access = await getAccess(createBearerClient(token), { token, requirePayment: false });
    assert.equal(access.status, invited ? "authorized" : "forbidden");
    assert.deepEqual(requests.map(r => new URL(r.url).pathname), ["/auth/v1/user", "/rest/v1/allowlist"]);
  });
}

test("paid access uses one verified identity for Auth, RLS checks and handler queries", async (t) => {
  const requests = mockSupabase(t.mock);
  const route = withUser(async (_req, { user, supabase }) => {
    await supabase.from("allowlist").select("email");
    return NextResponse.json({ id: user.id });
  }, { allowBearer: true });
  const response = await route(bearerRequest(), { params: Promise.resolve({}) });
  assert.deepEqual(await response.json(), { id: user.id });
  assert.equal(requests.length, 4);
  for (const request of requests) {
    assert.equal(request.headers.get("authorization"), `Bearer ${token}`);
  }
  const urls = requests.map(r => new URL(r.url));
  const invitation = urls.find(u => u.pathname.endsWith("/allowlist"))?.searchParams;
  assert.equal(invitation?.get("email"), "eq.person@example.com");
  const payment = urls.find(u => u.pathname.endsWith("/user_payments"))?.searchParams;
  assert.equal(payment?.get("user_id"), `eq.${user.id}`);
  assert.equal(payment?.get("status"), "eq.completed");
});

test("malformed authorization cannot fall back to a cookie session", async (t) => {
  const requests = mockSupabase(t.mock);
  const route = withUser(async () => assert.fail("handler ran"), { allowBearer: true });
  const response = await route(bearerRequest("Bearer invalid token"), { params: Promise.resolve({}) });
  assert.equal(response.status, 401);
  assert.equal(requests.length, 0);
});

test("page access sends users to an allowed destination without a redirect loop", () => {
  for (const [path, status, destination] of [
    ["/app/settings", "anonymous", "/sign-in"],
    ["/payment", "forbidden", "/sign-in"],
    ["/", "unpaid", "/onboarding"],
    ["/app/rolodex", "unpaid", "/onboarding"],
    ["/payment", "unpaid", null],
    ["/sign-in", "authorized", "/app/rolodex"],
    ["/onboarding", "authorized", "/app/rolodex"],
    ["/app", "unavailable", "/sign-in?error=service_unavailable"],
  ] as const) {
    assert.equal(pageRedirect(path, status), destination, `${status} on ${path}`);
    if (destination) assert.equal(pageRedirect(destination.split("?")[0], status), null);
  }
});
