import { requiredRolodexId } from "@/server/rolodex/validation";
import { NextResponse } from "next/server";
import { readJsonObject, requiredString, withUser } from "@/server/api/route";
import { addWebsite, deleteWebsite } from "@/server/rolodex/websites";

// POST - Add a website to a person
export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const peopleId = requiredRolodexId(body.people_id, "people_id");
    const url = requiredString(body.url, "url");

    const website = await addWebsite(supabase, user.id, { peopleId, url });
    return NextResponse.json({ website });
});

// DELETE - Remove a website
export const DELETE = withUser(async (req, { supabase, user }) => {
    const { searchParams } = new URL(req.url);
    const websiteId = requiredRolodexId(searchParams.get("id"), "Website ID");

    await deleteWebsite(supabase, user.id, websiteId);
    return NextResponse.json({ success: true });
});
