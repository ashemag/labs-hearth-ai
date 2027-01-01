import axios from "axios";
import { type NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, readJsonObject } from "@/server/api/route";
import { parseEmail } from "@/server/auth/email";
import { notifyError, notifySlack } from "@/lib/slack/notify";
import { createAdminClient } from "@/lib/supabase/admin";

type WaitlistValues = {
  name?: string;
  email: string;
  twitterUrl?: string;
  linkedinUrl?: string;
  why?: string;
  role?: string;
  company?: string;
};

function formatWaitlistSlackMessage(values: WaitlistValues) {
  const lines = [
    "📥 *New waitlist signup*",
    values.name ? `Name: ${values.name}` : null,
    values.email ? `Email: ${values.email}` : null,
    values.company ? `Company: ${values.company}` : null,
    values.role ? `Role: ${values.role}` : null,
    values.twitterUrl ? `X: ${values.twitterUrl}` : null,
    values.linkedinUrl ? `LinkedIn: ${values.linkedinUrl}` : null,
    values.why ? `Why: ${values.why}` : null,
  ];

  return lines.filter(Boolean).join("\n");
}

function normalizeUrlBase(value: string) {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function getWaitlistEndpoint() {
  const apiUrl = process.env.API_URL?.trim();
  const endpoint = process.env.WAITLIST_ENDPOINT?.trim();

  if (!apiUrl || !endpoint) {
    return null;
  }

  const base = normalizeUrlBase(apiUrl);
  const path = endpoint.replace(/^\/+/, "");
  try {
    return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
  } catch {
    return null;
  }
}

async function saveWaitlistFallback(email: string) {
  const supabase = createAdminClient();
  const { error } = await supabase.from("waitlist").insert({ email });

  if (error && error.code !== "23505") {
    throw new Error(error.message);
  }

  return { message: "You're on the waitlist." };
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonObject(request);
    const values: WaitlistValues = { ...body, email: parseEmail(body.email) };
    const processedValues = {
      name: values.name,
      email: values.email,
      twitter_url: values.twitterUrl,
      linkedin_url: values.linkedinUrl,
      why: values.why,
      role: values.role,
      company: values.company,
    };
    const waitlistEndpoint = getWaitlistEndpoint();
    const data = waitlistEndpoint
      ? (
          await axios.post(waitlistEndpoint, processedValues, {
            headers: { "X-API-Key": process.env.CLOUDRUN_API_TOKEN },
          })
        ).data
      : await saveWaitlistFallback(values.email);

    notifySlack(formatWaitlistSlackMessage(values)).catch(() => {});

    return NextResponse.json({ data });
  } catch (error: unknown) {
    if (error instanceof ApiError) return apiError(error.message, error.status);
    notifyError("/api/waitlist", "Failed to submit waitlist signup").catch(() => {});
    return apiError("Could not join the waitlist. Please try again.", 502);
  }
}
