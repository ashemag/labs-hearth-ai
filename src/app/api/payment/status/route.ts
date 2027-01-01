import { NextResponse } from "next/server";
import { ApiError, withUser } from "@/server/api/route";

export const dynamic = "force-dynamic";

export const GET = withUser(async (_req, { supabase, user }) => {
    const { data: payment, error } = await supabase
        .from("user_payments")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "completed")
        .limit(1)
        .maybeSingle();

    if (error) throw new ApiError("Could not load payment status", 503);

    return NextResponse.json({
        hasPaid: !!payment,
        payment: payment || null,
    });
}, { requirePayment: false });
