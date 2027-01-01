import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError, apiError, serverError } from "@/server/api/route";
import { isAllowlisted } from "@/server/auth/access";
import { buildWebMagicLink, getLocalOrigin } from "@/server/auth/links";

type AdminClient = ReturnType<typeof createAdminClient>;
type DevelopmentAction = (admin: AdminClient, origin: string) => Promise<object>;

export function withDevelopmentAuth(action: DevelopmentAction, { allowMissingOrigin = false } = {}) {
  return async (request: Request) => {
    if (process.env.NODE_ENV !== "development") return apiError("Not available", 404);
    const origin = getLocalOrigin(request);
    const caller = request.headers.get("origin");
    if (!origin || (caller !== origin && !(caller === null && allowMissingOrigin))) {
      return apiError("Local requests only", 403);
    }

    try {
      const result = await action(createAdminClient(), origin);
      return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      if (error instanceof ApiError) return apiError(error.message, error.status);
      return apiError("Development authentication failed", 500);
    }
  };
}

async function generateTokenHash(admin: AdminClient, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) serverError("Failed to generate login link");
  return data.properties.hashed_token;
}

async function getDeveloperLogin(admin: AdminClient) {
  const email = process.env.DEV_EMAIL?.trim().toLowerCase();
  if (!email) throw new ApiError("DEV_EMAIL is not configured", 403);
  if (!(await isAllowlisted(admin, email))) throw new ApiError("DEV_EMAIL must be on the allowlist", 403);

  return { email, tokenHash: await generateTokenHash(admin, email) };
}

export async function getDeveloperLink(admin: AdminClient, origin: string) {
  const { email, tokenHash } = await getDeveloperLogin(admin);
  return { email, url: buildWebMagicLink(origin, tokenHash) };
}

export async function getDeveloperSession(admin: AdminClient) {
  const { tokenHash } = await getDeveloperLogin(admin);
  const { data, error } = await admin.auth.verifyOtp({ type: "email", token_hash: tokenHash });
  if (error || !data.session) serverError("Failed to verify login");

  const { access_token, refresh_token, user } = data.session;
  return { access_token, refresh_token, user: { id: user.id, email: user.email } };
}

export async function createTestUser(admin: AdminClient, origin: string) {
  const email = `test-user-${randomUUID()}@test.hearth.ai`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { hearth_test_user: true },
  });
  if (error || !data.user) serverError("Failed to create test user");

  const userId = data.user.id;
  try {
    const magicLink = buildWebMagicLink(origin, await generateTokenHash(admin, email));
    const { error: insertError } = await admin.from("allowlist").insert({ email });
    if (insertError) serverError("Failed to allow test user");

    return { success: true, testUser: { email, userId, magicLink } };
  } catch (error) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
    if (cleanupError) serverError("Could not remove the unfinished test account");
    throw error;
  }
}

export async function cleanUpTestUsers(admin: AdminClient) {
  const { data: entries, error } = await admin
    .from("allowlist")
    .select("email")
    .like("email", "test-user-%@test.hearth.ai");
  if (error) serverError("Failed to find test accounts");
  const testEmails = new Set(entries.map(({ email }) => email));
  if (!testEmails.size) return { message: "No test users to clean up" };

  // Finish pagination before deleting users so pages cannot shift mid-scan.
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) serverError("Failed to find test users");
    for (const { email, id, app_metadata } of data.users) {
      if (!email || !testEmails.has(email)) continue;
      // Older test accounts used the creation timestamp before metadata was added.
      if (app_metadata.hearth_test_user === true || /^test-user-\d{13}@test\.hearth\.ai$/.test(email)) {
        users.push({ email, id });
      }
    }
    if (!data.nextPage) break;
  }

  for (const { email, id } of users) {
    // Payment rows cascade when the auth user is deleted.
    const { error: deleteError } = await admin.auth.admin.deleteUser(id);
    if (deleteError) serverError("Failed to delete test user");
    const { error: revokeError } = await admin.from("allowlist").delete().eq("email", email);
    if (revokeError) serverError("Failed to remove test user from allowlist");
  }

  return { success: true, deletedCount: users.length, message: `Cleaned up ${users.length} test user(s)` };
}
