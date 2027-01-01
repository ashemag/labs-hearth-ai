import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { completeDesignPartnerPayment } from "@/server/payment/checkout";

export const POST = withUser(async (_req, { supabase, user }) => {
    return NextResponse.json(await completeDesignPartnerPayment(supabase, user.id));
}, { requirePayment: false });
