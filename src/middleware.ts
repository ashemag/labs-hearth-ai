import { updateSession } from "@/lib/supabase/middleware";

export const middleware = updateSession;

// Only pages that depend on the session. API handlers authorize independently.
export const config = {
  matcher: ["/", "/sign-in", "/sign-up", "/app/:path*", "/onboarding", "/payment"],
};
