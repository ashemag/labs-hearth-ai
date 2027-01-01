import assert from "node:assert/strict";
import test from "node:test";
import { createServerClient } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { withDevelopmentAuth } from "@/server/auth/development";

const url = "https://supabase.invalid";
const key = "test-anon-key";
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key;
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-admin-key";

for (const invited of [true, false]) {
  test(`a redirect preserves ${invited ? "refreshed" : "cleared"} session cookies`, async (t) => {
    const user = { id: "user-id", email: "member@example.com" };
    const session = { user, access_token: "old", refresh_token: "refresh", expires_in: 3600 };
    const request = new NextRequest(invited ? "https://app.example.com/" : "https://app.example.com/app");
    const calls: string[] = [];

    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url.pathname);
      switch (url.pathname) {
        case "/auth/v1/verify": return Response.json(session);
        case "/auth/v1/token": return Response.json({ ...session, access_token: "new", expires_in: 3600 });
        case "/auth/v1/user": return Response.json(user);
        case "/auth/v1/logout": return Response.json({});
        case "/rest/v1/allowlist": return Response.json(invited ? [{ email: user.email }] : []);
        case "/rest/v1/user_payments": return Response.json([{ status: "completed" }]);
        default: return Response.json({}, { status: 404 });
      }
    });

    // Let the installed SSR client serialize the cookie as it does on the real callback.
    const client = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) => {
          for (const { name, value } of cookies) request.cookies.set(name, value);
        },
      },
    });
    await client.auth.verifyOtp({ type: "email", token_hash: "one-time-token" });
    const [previous] = request.cookies.getAll();
    assert.ok(previous?.value);

    const afterExpiry = Date.now() + 3_601_000;
    t.mock.method(Date, "now", () => afterExpiry);
    const response = await updateSession(request);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("location"), `https://app.example.com${invited ? "/app/rolodex" : "/sign-in"}`);
    const cookie = response.cookies.get(previous.name);
    assert.ok(cookie);
    assert.notEqual(cookie.value, previous.value);
    assert.equal(Boolean(cookie.value), invited);
    assert.ok(calls.includes("/auth/v1/token"));
    assert.equal(calls.includes("/auth/v1/logout"), !invited);
  });
}

test("development shortcuts reject nonlocal hosts, mismatched origins and production", async () => {
  const route = withDevelopmentAuth(async () => ({ success: true }));
  const local = "http://localhost:3000";
  const request = (headers: Record<string, string>) =>
    route(new Request(local + "/api/auth/dev-login", { headers: { host: "localhost:3000", ...headers } }));

  const previous = process.env.NODE_ENV;
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.equal((await request({ origin: local })).status, 404);
    Object.assign(process.env, { NODE_ENV: "development" });
    assert.equal((await request({})).status, 403);
    assert.equal((await request({ origin: local, host: "localhost.example.com:3000" })).status, 403);
    assert.equal((await request({ origin: "http://localhost:4000" })).status, 403);
    assert.equal((await request({ origin: local })).status, 200);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: previous });
  }
});
