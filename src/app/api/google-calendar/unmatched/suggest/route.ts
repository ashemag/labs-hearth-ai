import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { suggestAttendees } from "@/server/google-calendar/suggestions";

export const POST = withUser(async (_req, context) => {
    const suggestions = await suggestAttendees(context);
    return NextResponse.json({ suggestions });
});
