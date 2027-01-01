import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { createDesignPartnerPaymentIntent } from "@/server/payment/checkout";

export const POST = withUser(async (_req, { supabase, user }) => {
    return NextResponse.json(await createDesignPartnerPaymentIntent(supabase, user));
}, { requirePayment: false });
