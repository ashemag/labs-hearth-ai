import { NextResponse } from "next/server";
import { readJsonObject, withUser } from "@/server/api/route";
import { setDefaultList } from "@/server/user/profile";

// PUT - Choose the list the contacts page opens on. Null goes back to Curated.
export const PUT = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    return NextResponse.json(await setDefaultList(supabase, user.id, body.list_id));
});
