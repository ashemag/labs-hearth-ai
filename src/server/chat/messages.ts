import { badRequest } from "@/server/api/route";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function parseMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input) || !input.length) badRequest("Messages are required");
  if (input.length > 200) badRequest("Conversation too long. Start a new chat.");

  let characters = 0;
  return input.map((message): ChatMessage => {
    if (
      !message ||
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim()
    ) {
      badRequest("Each message needs a user or assistant role and text content.");
    }
    characters += message.content.length;
    if (characters > 120_000) badRequest("Conversation too long. Start a new chat.");

    // Never forward client-supplied tool calls or provider metadata.
    return { role: message.role, content: message.content };
  });
}
