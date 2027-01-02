import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeSlackGrant, tokenFields } from "./oauth";

const refreshBufferMs = 5 * 60_000;
const refreshes = new Map<string, Promise<string>>();

/** A signed event identifies the workspace. Only the installer can access the linked Hearth account. */
export async function getSlackMessageOwner(teamId: string, sender: string): Promise<string | null> {
  if (!sender?.trim()) return null;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;

  const { data, error } = await createAdminClient()
    .from("slack_tokens")
    .select("user_id, authed_user_id")
    .eq("team_id", teamId)
    .maybeSingle();
  if (error) {
    console.error("[Slack] Workspace lookup failed");
    return null;
  }
  return data?.authed_user_id === sender ? data.user_id ?? null : null;
}

async function readToken(teamId: string) {
  const { data, error } = await createAdminClient()
    .from("slack_tokens")
    .select("bot_token, refresh_token, expires_at, updated_at")
    .eq("team_id", teamId)
    .maybeSingle();
  if (error || !data?.bot_token?.trim()) throw new Error("Slack token unavailable");
  return data;
}

export async function getValidSlackToken(teamId: string): Promise<string> {
  const pending = refreshes.get(teamId);
  if (pending) return pending;

  const row = await readToken(teamId);
  const token = row.bot_token.trim();
  if (!row.expires_at || Date.parse(row.expires_at) > Date.now() + refreshBufferMs) return token;
  return forceRefreshSlackToken(teamId, token);
}

async function rotateToken(teamId: string, expiredToken?: string): Promise<string> {
  const row = await readToken(teamId);
  // Another request may already have rotated the rejected token.
  if (expiredToken && row.bot_token.trim() !== expiredToken) return row.bot_token.trim();
  if (!row.refresh_token) throw new Error("Slack refresh token unavailable");

  const grant = await exchangeSlackGrant({ grant_type: "refresh_token", refresh_token: row.refresh_token });
  const fields = tokenFields(grant, row.refresh_token);
  // Do not overwrite a concurrent reauthorization or recreate a disconnected workspace.
  const { data, error } = await createAdminClient()
    .from("slack_tokens")
    .update(fields)
    .eq("team_id", teamId)
    .eq("updated_at", row.updated_at)
    .select("team_id")
    .maybeSingle();
  if (error) throw new Error("Failed to store Slack token");
  if (!data) return (await readToken(teamId)).bot_token.trim();
  return fields.bot_token;
}

/** A rotating refresh token must only be exchanged once across concurrent events. */
export function forceRefreshSlackToken(teamId: string, expiredToken?: string): Promise<string> {
  const pending = refreshes.get(teamId);
  if (pending) return pending;
  const refresh = rotateToken(teamId, expiredToken).finally(() => refreshes.delete(teamId));
  refreshes.set(teamId, refresh);
  return refresh;
}
