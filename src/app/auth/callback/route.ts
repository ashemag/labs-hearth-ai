import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authUnavailable } from "@/server/auth/access";
import { getAppOrigin, postLoginUrl, readCredential } from "@/server/auth/links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirect(url: URL) {
  return NextResponse.redirect(url, {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

export async function GET(request: Request) {
  const origin = getAppOrigin(request);
  const params = new URL(request.url).searchParams;
  const credential = readCredential(params);
  const invalidLink = new URL("/sign-in?error=invalid_link", origin);
  const unavailable = new URL("/sign-in?error=service_unavailable", origin);

  if (!credential) return redirect(invalidLink);

  try {
    const { auth } = await createClient();
    const { data, error } = "code" in credential
      ? await auth.exchangeCodeForSession(credential.code)
      : await auth.verifyOtp(credential);

    if (authUnavailable(error)) return redirect(unavailable);
    if (error || !data.session) return redirect(invalidLink);

    return redirect(postLoginUrl(origin, params.get("next")));
  } catch {
    return redirect(unavailable);
  }
}
