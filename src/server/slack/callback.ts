import { NextResponse } from "next/server";
import { verifyOAuthState } from "@/lib/oauth-state";
import { exchangeSlackGrant, tokenFields } from "@/lib/slack/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSlackOAuthRedirectUri } from "./workspaces";

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  function failure(reason: string) {
    const url = new URL("/slack/error", origin);
    url.searchParams.set("reason", reason);
    return NextResponse.redirect(url);
  }

  if (searchParams.get("error")) return failure("access_denied");
  const code = searchParams.get("code");
  if (!code) return failure("missing_code");

  try {
    const state = verifyOAuthState(searchParams.get("state") ?? "", "slack");
    if (!state) return failure("invalid_state");
    const grant = await exchangeSlackGrant({ code, redirect_uri: getSlackOAuthRedirectUri(origin) });
    const installerId = grant.authed_user?.id?.trim();
    if (!grant.ok || !grant.team?.id || !grant.access_token?.trim() || !installerId) {
      const reason = grant.error;
      return failure(reason && /^[a-z_]{1,64}$/.test(reason) ? reason : "api_error");
    }

    try {
      const db = createAdminClient();
      const fields = {
        team_name: grant.team.name,
        bot_user_id: grant.bot_user_id,
        authed_user_id: installerId,
        scope: grant.scope,
        ...tokenFields(grant),
      };
      // team_id is unique across accounts. Never transfer an existing connection
      // to another Hearth user, even if two installations race.
      const { error } = await db.from("slack_tokens").insert({
        user_id: state.userId,
        team_id: grant.team.id,
        ...fields,
      });
      if (error?.code === "23505") {
        const refreshed = await db.from("slack_tokens")
          .update(fields)
          .eq("team_id", grant.team.id)
          .eq("user_id", state.userId)
          .select("id");
        if (refreshed.error) return failure("storage_failed");
        if (refreshed.data.length !== 1) return failure("workspace_linked");
      } else if (error) {
        return failure("storage_failed");
      }
    } catch {
      return failure("storage_exception");
    }
    return NextResponse.redirect(new URL("/slack/success", origin));
  } catch {
    return failure("exception");
  }
}
