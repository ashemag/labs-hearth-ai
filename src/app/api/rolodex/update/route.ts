import { NextResponse } from "next/server";
import { readJsonObject, withUser } from "@/server/api/route";
import { parseContactUpdate, updateContact } from "@/server/rolodex/contacts";

export const PATCH = withUser(async (req, { supabase, user }) => {
    const input = parseContactUpdate(await readJsonObject(req));
    const person = await updateContact(supabase, user.id, input);
    return NextResponse.json({ success: true, person });
});
