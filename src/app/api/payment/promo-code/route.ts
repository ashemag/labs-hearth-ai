import { NextResponse } from "next/server";
import {
    readJsonObject,
    requiredString,
    withUser,
} from "@/server/api/route";
import {
    getFirstHundredPromoStatus,
    redeemFirstHundredPromo,
} from "@/server/payment/checkout";

export const dynamic = "force-dynamic";

export const GET = withUser(async (_req, { user }) => {
    return NextResponse.json(await getFirstHundredPromoStatus(user.id));
}, { requirePayment: false });

export const POST = withUser(async (req, { supabase, user }) => {
    const body = await readJsonObject(req);
    const code = requiredString(body.code, "code");
    return NextResponse.json(await redeemFirstHundredPromo(supabase, user, code));
}, { requirePayment: false });
