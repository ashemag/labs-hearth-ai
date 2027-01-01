import { createServerClient } from "@supabase/ssr";
import { sessionCookieOptions } from "./cookies";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

// Route handlers can persist session changes directly to their response.
export async function createClient() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: sessionCookieOptions,
      cookies: {
        getAll: () => store.getAll(),
        setAll(changes) {
          for (const { name, value, options } of changes) {
            store.set(name, value, options);
          }
        },
      },
    }
  );
}

// Electron sends a token instead of browser cookies. Use the same identity
// for getUser and every database or storage request made by the handler.
export function createBearerClient(token: string) {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    }
  );
}
