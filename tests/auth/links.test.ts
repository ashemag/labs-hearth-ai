import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET as callback } from "@/app/auth/callback/route";
import { POST } from "@/app/api/auth/magic-link/route";
import { MAGIC_LINK_RATE_LIMIT_MAX, MAGIC_LINK_RATE_LIMIT_WINDOW_MS } from "@/lib/constants";
import { buildWebMagicLink, getAppOrigin, nativeCallback, postLoginUrl, readCredential } from "@/server/auth/links";
import { retryAfterSeconds } from "@/server/auth/rate-limit";

const origin = "https://app.example.com";
process.env.NEXT_PUBLIC_APP_URL = origin;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";
process.env.RESEND_API_KEY = "mock-email-key";

function request(body: string) {
  return POST(new NextRequest("https://untrusted.invalid/api/auth/magic-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  }));
}

test("only the configured app origin and exact native endpoints receive sign-in links", () => {
  assert.equal(getAppOrigin(new Request("https://untrusted.invalid")), origin);
  for (const path of ["/auth/ios-callback", "/auth/electron-callback"]) {
    assert.equal(nativeCallback(origin, origin + path), origin + path);
    for (const invalid of [
      "https://user@app.example.com" + path,
      "http://app.example.com" + path,
      "https://app.example.com:8080" + path,
      origin + path + "?next=/",
      origin + path + "#extra",
    ]) {
      assert.equal(nativeCallback(origin, invalid), undefined);
    }
  }
});

test("post-login destinations stay inside the app and never point to API or auth endpoints", () => {
  const settings = "/app/settings?tab=calendar";
  assert.equal(postLoginUrl(origin, settings).href, origin + settings);
  for (const next of [null, "//example.org", "/\\example.org", "https://example.org", "/app/../api", "/auth/callback"]) {
    assert.equal(postLoginUrl(origin, next).href, origin + "/");
  }
});

test("callback accepts PKCE and current or previously issued email links", () => {
  assert.deepEqual(readCredential(new URLSearchParams("code=abc")), { code: "abc" });
  for (const type of ["email", "magiclink"]) {
    assert.deepEqual(readCredential(new URLSearchParams({ token_hash: "token", type })), { token_hash: "token", type });
  }
});

test("invalid callbacks use a clean, uncached sign-in redirect", async () => {
  for (const params of [
    "",
    "error=denied&error_description=private",
    "token_hash=private&type=recovery",
    "token_hash=private&type=email&code=also-private",
  ]) {
    const response = await callback(new Request(`${origin}/auth/callback?${params}`));
    assert.equal(response.headers.get("location"), origin + "/sign-in?error=invalid_link");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  }
});

test("the fixed email limit expires at the end of the window", () => {
  const email = "rate-limit@example.com";
  const now = Date.now();
  for (let i = 0; i < MAGIC_LINK_RATE_LIMIT_MAX; i++) assert.equal(retryAfterSeconds(email, now), 0);
  assert.equal(retryAfterSeconds(email, now + 1), MAGIC_LINK_RATE_LIMIT_WINDOW_MS / 1000);
  assert.equal(retryAfterSeconds(email, now + MAGIC_LINK_RATE_LIMIT_WINDOW_MS), 0);
});

test("bad JSON, invalid addresses and untrusted redirects never reach auth or email providers", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("unexpected provider call"));
  for (const input of ["{", "null", "[]", "{}", '{"email":"oops"}', '{"email":42}',
    '{"email":"user@example.com","redirectTo":"https://other.invalid/auth/ios-callback"}']) {
    assert.equal((await request(input)).status, 400);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("an absent invitation offers the waitlist, a failed lookup does not", async (t) => {
  t.mock.method(console, "error", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const body = JSON.stringify({ email: "new@example.com" });
  const denied = await request(body);
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: "not_allowed" });
  fetch.mock.mockImplementation(async () => Response.json({ message: "db detail" }, { status: 500 }));
  const failed = await request(body);
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /db detail|not_allowed/);
  assert.equal(fetch.mock.callCount(), 2);
});

for (const destination of ["web", "electron", "ios"]) {
  test(`${destination} sign-in emails a one-time link without returning it to the caller`, async (t) => {
    const email = "member@example.com";
    const redirectTo = destination === "web" ? undefined : `${origin}/auth/${destination}-callback`;
    let mail: { text: string; html: string; to: string[] } | undefined;
    t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.pathname === "/rest/v1/allowlist") {
        assert.equal(url.searchParams.get("email"), "eq." + email);
        return Response.json([{ email }]);
      }
      if (url.pathname === "/auth/v1/admin/generate_link") {
        assert.equal((await req.json()).email, email);
        return Response.json({
          action_link: "https://supabase.invalid/auth/v1/verify?token=secret&type=magiclink",
          hashed_token: "secret",
          verification_type: "magiclink",
        });
      }
      assert.equal(url.pathname, "/emails");
      mail = await req.json();
      return Response.json({ id: "mail-id" });
    });

    const response = await request(JSON.stringify({ email: " Member@Example.COM ", redirectTo }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
    assert.ok(mail);
    assert.ok(mail.to.includes(email));
    const href = mail.html.match(/href="([^"]+)"/)?.[1].replaceAll("&amp;", "&");
    assert.ok(href && mail.text.includes(href));
    const link = new URL(href);
    if (redirectTo) {
      assert.equal(link.origin, "https://supabase.invalid");
      assert.equal(link.searchParams.get("redirect_to"), redirectTo);
    } else {
      assert.equal(href, buildWebMagicLink(origin, "secret"));
      assert.equal(link.searchParams.get("token_hash"), "secret");
      assert.equal(link.searchParams.get("type"), "email");
    }
  });
}
