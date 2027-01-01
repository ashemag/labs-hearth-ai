import { type NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, readJsonObject } from "@/server/api/route";
import { getAppOrigin } from "@/server/auth/links";
import { parseEmail } from "@/server/auth/email";
import { requestMagicLink } from "@/server/auth/magic-link";
import { retryAfterSeconds } from "@/server/auth/rate-limit";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request);
    const email = parseEmail(body.email);
    const retryAfter = retryAfterSeconds(email);
    if (retryAfter) {
      const response = apiError("Too many requests. Please try again later.", 429);
      response.headers.set("Retry-After", String(retryAfter));
      return response;
    }

    await requestMagicLink(email, getAppOrigin(request), body.redirectTo);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ApiError) return apiError(error.message, error.status);
    console.error("Could not process sign-in request");
    return apiError("Could not reach the sign-in service. Please try again.", 503);
  }
}
