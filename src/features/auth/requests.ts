export type SignInResult = "sent" | "not-allowed" | "waitlist-joined";

export const serviceUnavailable = "Could not reach the sign-in service. Please try again.";

export async function submitEmail(
  action: "sign-in" | "waitlist",
  email: string,
): Promise<SignInResult | { error: string }> {
  const waitlist = action === "waitlist";
  const fallback = waitlist ? "Could not join the waitlist. Please try again." : serviceUnavailable;

  try {
    const response = await fetch(waitlist ? "/api/waitlist" : "/api/auth/magic-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    if (waitlist) return response.ok ? "waitlist-joined" : { error: fallback };

    const data = await response.json();
    if (response.ok && data?.success === true) return "sent";
    if (response.status === 403 && data?.error === "not_allowed") return "not-allowed";
    return { error: typeof data?.error === "string" && data.error ? data.error : fallback };
  } catch {
    return { error: fallback };
  }
}
