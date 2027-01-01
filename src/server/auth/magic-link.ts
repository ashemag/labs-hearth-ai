import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError, badRequest } from "@/server/api/route";
import { isAllowlisted } from "./access";
import { buildWebMagicLink, nativeCallback } from "./links";
import { sendSignInEmail } from "./magic-link-email";

export async function requestMagicLink(email: string, origin: string, redirectTo: unknown) {
  const native = nativeCallback(origin, redirectTo);
  if (redirectTo != null && !native) badRequest("Invalid sign-in destination.");

  const admin = createAdminClient();
  if (!(await isAllowlisted(admin, email))) throw new ApiError("not_allowed", 403);

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: native ?? `${origin}/auth/callback` },
  });
  if (error || !data.properties?.hashed_token) {
    throw new ApiError("Could not generate a sign-in link. Please try again.", 502);
  }

  // Web links exchange a one-time hash for server cookies. Native clients
  // still need Supabase's verification redirect to deliver session tokens.
  let link = buildWebMagicLink(origin, data.properties.hashed_token);
  if (native) {
    const url = new URL(data.properties.action_link);
    url.searchParams.set("redirect_to", native);
    link = url.toString();
  }

  try {
    await sendSignInEmail(email, origin, link);
  } catch {
    throw new ApiError("Could not send the sign-in email. Please try again.", 502);
  }
}
