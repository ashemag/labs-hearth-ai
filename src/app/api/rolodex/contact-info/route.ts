import { requiredRolodexId } from "@/server/rolodex/validation";
import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import {
    readJsonObject,
    requiredEnum,
    requiredString,
    withUser,
} from "@/server/api/route";
import {
    addContactInfo,
    deleteContactInfo,
    listContactInfo,
} from "@/server/rolodex/contact-info";
import { matchCalendarEventsForEmail } from "@/server/google-calendar/match-email";

// GET - Fetch contact info for a specific contact
export const GET = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const peopleId = requiredRolodexId(searchParams.get("people_id"), "people_id");

    const contactInfo = await listContactInfo(supabase, user.id, peopleId);
    return NextResponse.json({ contact_info: contactInfo });
});

// POST - Add phone/email to a contact
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const peopleId = requiredRolodexId(body.people_id, "people_id");
    const type = requiredEnum(body.type, ["phone", "email"] as const, "type");
    const value = requiredString(body.value, "value");

    const contactInfo = await addContactInfo(supabase, user.id, { peopleId, type, value });

    if (type === "email") {
        waitUntil(
            matchCalendarEventsForEmail(supabase, user.id, peopleId, contactInfo).catch(() => {
                console.error("Background calendar email match failed");
            })
        );
    }

    return NextResponse.json({
        success: true,
        contact_info: contactInfo,
        calendar_match_queued: type === "email",
    });
});

// DELETE - Remove phone/email from a contact
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const id = requiredRolodexId(searchParams.get("id"), "id");

    await deleteContactInfo(supabase, user.id, id);
    return NextResponse.json({ success: true });
});
