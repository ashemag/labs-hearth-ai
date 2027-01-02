import { decrypt } from "@/lib/crypto";
import type { ToolContext } from "@/lib/agent/executor";
import { badRequest, serverError } from "@/server/api/route";
import { runChatAgent } from "./agent";
import { parseMessages } from "./messages";

export async function chatReply(context: ToolContext, input: unknown, signal?: AbortSignal) {
  const messages = parseMessages(input);
  const { data: settings, error } = await context.supabase
    .from("user_ai_settings")
    .select("provider, api_key_encrypted")
    .eq("user_id", context.userId)
    .maybeSingle();

  if (error) serverError("Failed to fetch AI settings");
  if (!settings?.api_key_encrypted) {
    badRequest("No AI provider configured. Go to Settings to add your API key.");
  }

  let apiKey: string;
  try {
    apiKey = decrypt(settings.api_key_encrypted);
  } catch {
    serverError("Failed to decrypt API key. Try re-saving it in Settings.");
  }

  try {
    return await runChatAgent(settings.provider, apiKey, messages, context, signal);
  } catch {
    // SDK errors may contain request bodies, private contacts or credentials.
    serverError("Failed to generate response");
  }
}
