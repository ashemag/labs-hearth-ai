import { forceRefreshSlackToken, getValidSlackToken } from "./token-manager";

type Method = "reactions.add" | "reactions.remove" | "chat.postMessage" | "conversations.history";
interface SlackResult {
  ok: boolean;
  error?: string;
  messages?: { text?: string; ts?: string }[];
}

export async function callSlackApi(
  token: string,
  method: Method,
  body: Record<string, string | boolean | undefined>,
): Promise<SlackResult> {
  const url = new URL(`https://slack.com/api/${method}`);
  const read = method === "conversations.history";
  if (read) {
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    method: read ? "GET" : "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${token}` },
    body: read ? undefined : JSON.stringify(body),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return { ok: false };
  return response.json();
}

/** Each event gets its own short-lived token cache. Feedback failures never repeat a data mutation. */
export function createMessageClient(teamId: string, channel: string, timestamp: string) {
  let currentToken: string | undefined;
  const token = async () => (currentToken ??= await getValidSlackToken(teamId));

  async function send(method: Method, params: Record<string, string | boolean | undefined>, benignError?: string) {
    try {
      const body = { channel, ...params };
      const initial = await token();
      let result = await callSlackApi(initial, method, body);
      if (!result.ok && result.error === "token_expired") {
        currentToken = await forceRefreshSlackToken(teamId, initial);
        result = await callSlackApi(currentToken, method, body);
      }
      if (result.ok) return result;
      if (benignError && result.error === benignError) return null;
    } catch {
      // Network and API errors can contain request data.
    }
    console.error(`[Slack] ${method} failed`);
    return null;
  }

  return {
    token,
    addReaction: (name: string) => send("reactions.add", { timestamp, name }, "already_reacted"),
    removeReaction: (name: string) => send("reactions.remove", { timestamp, name }, "no_reaction"),
    reply: (text: string, thread = timestamp) =>
      send("chat.postMessage", { text, thread_ts: thread, unfurl_links: false, unfurl_media: false }),
    async parentText(thread: string) {
      const result = await send("conversations.history", { latest: thread, limit: "1", inclusive: true });
      const message = result?.messages?.[0];
      // A deleted parent can leave the previous, unrelated message at the top of history.
      if (message?.ts && message.ts !== thread) return undefined;
      return message?.text || undefined;
    },
  };
}
