import { isAuthRetryableFetchError, type AuthError, type SupabaseClient, type User } from "@supabase/supabase-js";

export type Access =
  | { status: "authorized"; user: User }
  | { status: "anonymous" | "forbidden" | "unpaid" | "unavailable" };

export function authUnavailable(error: AuthError | null) {
  return isAuthRetryableFetchError(error) || (error?.status ?? 0) >= 500 || error?.status === 429;
}

export async function isAllowlisted(supabase: SupabaseClient, email: string) {
  const { data, error } = await supabase
    .from("allowlist")
    .select("email")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

async function hasCompletedPayment(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from("user_payments")
    .select("status")
    .eq("user_id", userId)
    .eq("status", "completed")
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

// Both page and API requests check access with the user's own RLS-scoped client.
// A failed lookup must not be treated as a revoked invitation or missing payment.
export async function getAccess(
  supabase: SupabaseClient,
  { token, requirePayment = true }: { token?: string; requirePayment?: boolean } = {}
): Promise<Access> {
  try {
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (authUnavailable(error)) return { status: "unavailable" };
    if (error || !user) return { status: "anonymous" };
    if (!user.email) return { status: "forbidden" };

    const [invited, paid] = await Promise.all([
      isAllowlisted(supabase, user.email),
      !requirePayment || hasCompletedPayment(supabase, user.id),
    ]);
    if (!invited) return { status: "forbidden" };
    if (!paid) return { status: "unpaid" };
    return { status: "authorized", user };
  } catch {
    console.error("Could not verify account access");
    return { status: "unavailable" };
  }
}
