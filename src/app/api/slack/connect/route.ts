import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { buildSlackOAuthUrl } from "@/server/slack/workspaces";

export const runtime = "nodejs";

export const GET = withUser(
  async (req, { user }) => {
    const slackUrl = buildSlackOAuthUrl({ userId: user.id, origin: new URL(req.url).origin });
    return NextResponse.redirect(slackUrl);
  },
  { unauthorizedRedirect: "/sign-in" },
);
