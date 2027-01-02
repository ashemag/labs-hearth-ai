import { createHmac, timingSafeEqual } from "node:crypto";
import { SLACK_PEOPLE_CHANNEL_ID } from "@/lib/constants";

export function verifySlackRequest(headers: Headers, raw: Uint8Array, now = Date.now()) {
  const secret = process.env.SLACK_SIGNING_SECRET;
  const signature = headers.get("x-slack-signature");
  const timestamp = headers.get("x-slack-request-timestamp");
  if (!secret || !signature || !timestamp) return false;
  if (!/^v0=[a-f0-9]{64}$/.test(signature) || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", secret).update(`v0:${timestamp}:`).update(raw).digest();
  return timingSafeEqual(new Uint8Array(expected), new Uint8Array(Buffer.from(signature.slice(3), "hex")));
}

export interface SlackFile {
  mimetype?: string;
  filetype?: string;
  url_private_download?: string;
  url_private?: string;
}

export interface SlackMessage {
  teamId: string;
  eventId: string;
  sender: string;
  channel: string;
  timestamp: string;
  threadTs?: string;
  text: string;
  files: SlackFile[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isSlackFile(file: unknown): file is SlackFile {
  return (
    isRecord(file) &&
    [file.mimetype, file.filetype, file.url_private_download, file.url_private].every(
      (value) => value === undefined || typeof value === "string",
    )
  );
}

export function parseSlackMessage(body: unknown): SlackMessage | null {
  if (!isRecord(body) || body.type !== "event_callback" || !isString(body.team_id)) return null;
  const event = body.event;
  if (!isRecord(event) || event.bot_id || event.bot_profile) return null;
  const { channel, ts, text, subtype, type, user } = event;
  if (!isString(channel) || !isString(ts) || !isString(text) || !isString(user)) return null;

  // App mentions are explicit. Other messages only belong here in a DM or the people channel.
  if (type !== "app_mention") {
    if (type !== "message" || (subtype && subtype !== "file_share")) return null;
    if (channel !== SLACK_PEOPLE_CHANNEL_ID && event.channel_type !== "im" && !channel.startsWith("D")) return null;
  }
  const normalized = text.replace(/<@[A-Z0-9]+>\s*/gi, "").trim();
  if (!normalized) return null;
  return {
    teamId: body.team_id,
    eventId: isString(body.event_id) ? body.event_id : `${channel}:${ts}`,
    sender: user,
    channel,
    timestamp: ts,
    threadTs: isString(event.thread_ts) ? event.thread_ts : undefined,
    text: normalized,
    files: Array.isArray(event.files) ? event.files.filter(isSlackFile) : [],
  };
}

// Both windows have fixed expiry, so expired entries always come first in insertion order.
function prune(records: Map<string, { expires: number }>, now: number) {
  for (const [key, record] of records) {
    if (record.expires > now) break;
    records.delete(key);
  }
}

/** Best-effort retry suppression and fixed-window sender quotas per application instance. */
export function createDeliveryGuard() {
  const events = new Map<string, { expires: number }>();
  const senders = new Map<string, { expires: number; count: number }>();
  return ({ teamId, eventId, sender }: SlackMessage, now = Date.now()) => {
    prune(events, now);
    prune(senders, now);
    const delivery = `${teamId}:${eventId}`;
    if (events.has(delivery)) return "duplicate";
    events.set(delivery, { expires: now + 60 * 60_000 });

    const key = `${teamId}:${sender}`;
    const quota = senders.get(key) ?? { expires: now + 60_000, count: 0 };
    if (quota.count >= 10) return "limited";
    quota.count++;
    senders.set(key, quota);
    return "accepted";
  };
}
