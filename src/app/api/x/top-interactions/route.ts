import { NextResponse } from "next/server";
import { ApiError, requiredString, withUser } from "@/server/api/route";
import { getTopXInteractions } from "@/server/rolodex/x-interactions";

export const GET = withUser(async (req, { user }) => {
    // Prevent cross-site navigation from spending the signed-in user's X credits.
    const site = req.headers.get("sec-fetch-site");
    if (site && site !== "same-origin") throw new ApiError("Search from Hearth.", 403);
    const username = requiredString(req.nextUrl.searchParams.get("username"), "X username");
    return NextResponse.json(await getTopXInteractions(user.id, username));
});
