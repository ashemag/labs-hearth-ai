type Grant = { code: string; redirect_uri: string } | { grant_type: "refresh_token"; refresh_token: string };

interface SlackGrant {
  ok: boolean;
  error?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  team?: { id?: string; name?: string };
  bot_user_id?: string;
  authed_user?: { id?: string };
  scope?: string;
}

/** Slack uses the same endpoint for initial installation and rotating refresh tokens. */
export async function exchangeSlackGrant(grant: Grant): Promise<SlackGrant> {
  const client_id = process.env.SLACK_CLIENT_ID;
  const client_secret = process.env.SLACK_SECRET;
  if (!client_id || !client_secret) throw new Error("Slack OAuth credentials not configured");

  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id, client_secret, ...grant }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return { ok: false, error: "api_error" };
  return response.json();
}

export function tokenFields(grant: SlackGrant, previousRefreshToken?: string) {
  const token = grant.access_token?.trim();
  if (!grant.ok || !token) throw new Error("Slack did not issue an access token");

  const refresh = grant.refresh_token?.trim() || previousRefreshToken || null;
  const now = Date.now();
  const issuedAt = new Date(now).toISOString();
  // Installations without token rotation can have neither an expiry nor a refresh token.
  const lifetime = grant.expires_in || (refresh ? 43_200 : null);
  return {
    bot_token: token,
    refresh_token: refresh,
    expires_at: lifetime ? new Date(now + lifetime * 1000).toISOString() : null,
    last_refreshed_at: issuedAt,
    updated_at: issuedAt,
  };
}
