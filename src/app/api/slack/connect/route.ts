// app/api/slack/connect/route.ts
// Initiates Slack OAuth flow with user ID in state
export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { buildSlackOAuthUrl } from "@/server/slack/workspaces";

export const GET = withUser(async (req, { user }) => {
  console.log(`[SLACK CONNECT] Initiating OAuth for user: ${user.id}`);
  const slackUrl = buildSlackOAuthUrl({ userId: user.id, origin: new URL(req.url).origin });

  console.log("[SLACK CONNECT] Redirecting to Slack OAuth");
  return NextResponse.redirect(slackUrl.toString());
}, { unauthorizedRedirect: "/sign-in" });
