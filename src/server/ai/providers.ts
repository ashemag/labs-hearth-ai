// Only server-owned destinations can receive a saved account key.
const compatible = new Map([
  ["openai", { baseURL: "https://api.openai.com/v1", chat: "gpt-4o", summary: "gpt-4o-mini" }],
  ["google", { baseURL: "https://generativelanguage.googleapis.com/v1beta/openai", chat: "gemini-2.0-flash", summary: "gemini-2.0-flash" }],
  ["mistral", { baseURL: "https://api.mistral.ai/v1", chat: "mistral-large-latest", summary: "mistral-small-latest" }],
  ["groq", { baseURL: "https://api.groq.com/openai/v1", chat: "llama-3.3-70b-versatile", summary: "llama-3.1-8b-instant" }],
  ["openrouter", { baseURL: "https://openrouter.ai/api/v1", chat: "anthropic/claude-sonnet-4", summary: "anthropic/claude-3-haiku" }],
]);

export const anthropic = { baseURL: "https://api.anthropic.com", model: "claude-sonnet-4-20250514" } as const;

export function supportsProvider(provider: string) {
  return provider === "anthropic" || compatible.has(provider);
}

export function compatibleProvider(provider: string, task: "chat" | "summary") {
  const config = compatible.get(provider);
  if (!config) throw new Error("Unsupported AI provider");
  return { baseURL: config.baseURL, model: config[task] };
}
