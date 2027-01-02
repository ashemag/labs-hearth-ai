import { NextResponse } from "next/server";
import { ApiError, readJsonObject, withUser } from "@/server/api/route";
import { getAppOrigin } from "@/server/auth/links";
import { deleteXSettings, getXSettings, saveXSettings } from "@/server/user/x-settings";

function requireSameOrigin(req: Request) {
    const site = req.headers.get("sec-fetch-site");
    if (site ? site !== "same-origin" : req.headers.get("origin") !== getAppOrigin(req)) {
        throw new ApiError("Update X settings from Hearth.", 403);
    }
}

export const GET = withUser(async (_req, { user }) => {
    return NextResponse.json(await getXSettings(user.id));
});

export const POST = withUser(async (req, { user }) => {
    requireSameOrigin(req);
    if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new ApiError("Expected JSON.", 415);
    }
    const body = await readJsonObject(req);
    return NextResponse.json(await saveXSettings(user.id, body.bearerToken));
});

export const DELETE = withUser(async (req, { user }) => {
    requireSameOrigin(req);
    return NextResponse.json(await deleteXSettings(user.id));
});
