import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAccess, type Access } from "@/server/auth/access";
import { getLocalOrigin } from "@/server/auth/links";
import { sessionCookieOptions } from "./cookies";

export function pageRedirect(path: string, status: Access["status"]) {
  const isPublic = path === "/" || path === "/sign-in" || path === "/sign-up";
  const isCheckout = path === "/onboarding" || path === "/payment";

  switch (status) {
    case "authorized":
      return isPublic || isCheckout ? "/app/rolodex" : null;
    case "unpaid":
      return isCheckout ? null : "/onboarding";
    case "anonymous":
    case "forbidden":
      return isPublic ? null : "/sign-in";
    case "unavailable":
      return isPublic ? null : "/sign-in?error=service_unavailable";
  }
}

export async function updateSession(request: NextRequest) {
  const pendingCookies = new Map<string, { value: string; options: CookieOptions }>();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: sessionCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookies) {
          for (const { name, value, options } of cookies) {
            request.cookies.set(name, value);
            pendingCookies.set(name, { value, options });
          }
        },
      },
    }
  );

  const { status } = await getAccess(supabase);
  if (status === "forbidden") {
    await supabase.auth.signOut({ scope: "local" });
  }

  const destination = pageRedirect(request.nextUrl.pathname, status);
  const response = destination
    ? NextResponse.redirect(new URL(destination, getLocalOrigin(request) ?? request.url))
    : NextResponse.next({ request: { headers: request.headers } });

  // Session refresh and sign-out can both change cookies before a redirect.
  for (const [name, { value, options }] of pendingCookies) {
    response.cookies.set(name, value, options);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
