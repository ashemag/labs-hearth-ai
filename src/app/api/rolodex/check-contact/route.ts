import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { checkContactExists } from "@/server/rolodex/contacts";

export const GET = withUser(async (req, { supabase, user }) => {
    const { searchParams } = req.nextUrl;
    const result = await checkContactExists(supabase, user.id, {
        name: searchParams.get("name"),
        linkedinUrl: searchParams.get("linkedinUrl"),
        xUsername: searchParams.get("xUsername"),
    });

    return NextResponse.json(result);
});
