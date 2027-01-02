import { callSlackApi } from "./api";

const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN?.trim();
const SLACK_CHANNEL_ID = process.env.SLACK_CHANNEL_ID?.trim();

function clean(value: string | null | undefined, max = 300): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function postSlackMessage(text: string, channel: string | null | undefined): Promise<boolean> {
  if (!SLACK_BOT_TOKEN || !channel) {
    return false;
  }

  try {
    const response = await callSlackApi(SLACK_BOT_TOKEN, "chat.postMessage", { channel, text });
    if (response.ok) return true;
  } catch {
    // Avoid logging provider responses or private notification text.
  }
  console.error("[Slack] Notification failed");
  return false;
}

export async function notifySlack(text: string): Promise<boolean> {
  return postSlackMessage(text, SLACK_CHANNEL_ID);
}

export async function notifyError(route: string, message: string, detail?: string): Promise<boolean> {
  const parts = [`🚨 *Error* in \`${clean(route, 120)}\``, clean(message, 250)];
  if (detail) {
    parts.push(`\`\`\`${clean(detail, 500)}\`\`\``);
  }
  return postSlackMessage(parts.join("\n"), SLACK_CHANNEL_ID);
}
