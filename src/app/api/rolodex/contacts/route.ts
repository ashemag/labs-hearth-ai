import { NextResponse } from "next/server";
import { readJsonObject, withUser } from "@/server/api/route";
import { contactPage, createContact, deleteContact, listContacts } from "@/server/rolodex/contacts";
import { nullableText, requiredRolodexId } from "@/server/rolodex/validation";

export const GET = withUser(async (req, { supabase, user }) => {
    const contacts = await listContacts(supabase, user.id, contactPage(req.nextUrl.searchParams));
    return NextResponse.json({ contacts });
});

export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const handle = nullableText(body.handle, "handle") ?? undefined;
    const name = nullableText(body.name, "name") ?? undefined;
    const contact = await createContact(supabase, user.id, { handle, name });
    return NextResponse.json({ contact });
});

export const DELETE = withUser(async (req, { supabase, user }) => {
    const contactId = requiredRolodexId(req.nextUrl.searchParams.get("id"), "Contact ID");
    await deleteContact(supabase, user.id, contactId);
    return NextResponse.json({ success: true });
});
