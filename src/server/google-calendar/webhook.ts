import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError } from "@/server/api/route";
import { syncGoogleCalendarAccount } from "./sync";

export async function POST(req: Request) {
    const channelId = req.headers.get("X-Goog-Channel-ID");
    const resourceId = req.headers.get("X-Goog-Resource-ID");
    const state = req.headers.get("X-Goog-Resource-State");

    if (!channelId || !resourceId) {
        return NextResponse.json({ error: "Missing headers" }, { status: 400 });
    }
    // Verification and unsupported notifications need no database access.
    if (state !== "exists" && state !== "update") return NextResponse.json({ ok: true });

    try {
        const db = createAdminClient();
        const { data: watch } = await db.from("google_calendar_watches")
            .select("user_id, google_oauth_id")
            .eq("channel_id", channelId)
            .eq("resource_id", resourceId)
            .maybeSingle()
            .throwOnError();
        if (watch) {
            await syncGoogleCalendarAccount(db, watch.user_id, { accountId: watch.google_oauth_id });
        }
    } catch (error) {
        // A 409 already cleared the expired cursor. The next sync will fetch a full window.
        if (!(error instanceof ApiError && error.status === 409)) {
            console.error("Calendar notification sync failed");
        }
    }
    // Acknowledge even stale channels or sync failures to avoid a retry storm.
    return NextResponse.json({ ok: true });
}
