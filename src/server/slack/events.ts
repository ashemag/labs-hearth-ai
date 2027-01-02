import { waitUntil } from "@vercel/functions";
import { NextResponse } from "next/server";
import { dispatchSlackMessage } from "./messages";
import { createDeliveryGuard, parseSlackMessage, verifySlackRequest } from "./webhook";

const checkDelivery = createDeliveryGuard();

export async function POST(req: Request) {
  const raw = new Uint8Array(await req.arrayBuffer());
  if (!verifySlackRequest(req.headers, raw)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body?.type === "url_verification") {
    return NextResponse.json({ challenge: body.challenge });
  }

  const message = parseSlackMessage(body);
  if (message) {
    const delivery = checkDelivery(message);
    if (delivery !== "duplicate") {
      // Keep even the workspace lookup off Slack's three-second acknowledgement path.
      waitUntil(
        dispatchSlackMessage(message, delivery).catch(() => {
          console.error("[Slack] Failed to process an event");
        }),
      );
    }
  }
  return NextResponse.json({ ok: true });
}
