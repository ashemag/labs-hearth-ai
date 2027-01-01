import type { CookieOptions } from "@supabase/ssr";

// The browser client also reads these cookies for Realtime and sign-out.
export const sessionCookieOptions: CookieOptions = {
  sameSite: "lax",
  path: "/",
  secure: (process.env.NEXT_PUBLIC_APP_URL || "https://labs.hearth.ai").startsWith("https://"),
};
