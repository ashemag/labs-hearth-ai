import { MAGIC_LINK_RATE_LIMIT_MAX, MAGIC_LINK_RATE_LIMIT_WINDOW_MS } from "@/lib/constants";

// Fixed windows keep insertion order equal to expiration order. Bound memory
// even if a single process receives a stream of distinct email addresses.
const attempts = new Map<string, { count: number; expiresAt: number }>();
const maxEntries = 10_000;

export function retryAfterSeconds(email: string, now = Date.now()) {
  for (const [key, entry] of attempts) {
    if (entry.expiresAt > now) break;
    attempts.delete(key);
  }

  const current = attempts.get(email);
  if (current) {
    if (current.count >= MAGIC_LINK_RATE_LIMIT_MAX) {
      return Math.ceil((current.expiresAt - now) / 1000);
    }
    current.count++;
  } else {
    if (attempts.size >= maxEntries) return 60;
    attempts.set(email, { count: 1, expiresAt: now + MAGIC_LINK_RATE_LIMIT_WINDOW_MS });
  }
  return 0;
}
