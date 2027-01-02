import { parseComplimentImage, requestComplimentImage } from "@/server/rolodex/ai/compliment-image";
import { createPerson, findPeopleByExactName } from "@/lib/people";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadScreenshot, ScreenshotError } from "./files";
import type { SlackMessage } from "./webhook";

interface ScreenshotResult {
  name: string;
  compliments: string[];
  context: string | null;
}

export function parseScreenshotResult(content: string, message: string): ScreenshotResult {
  const { personName, context, compliments } = parseComplimentImage(content);
  const from = message.match(/(?:compliment\s+)?from\s+([A-Za-z][A-Za-z\s]+?)(?:\s*[:-]|$)/i)?.[1];
  const name = from?.trim() || personName;
  if (!name || !compliments.length) {
    const missing = [!name && "person name", !compliments.length && "compliment text"].filter(Boolean).join(" and ");
    throw new ScreenshotError(`Could not extract ${missing} from the image. Try a clearer screenshot.`);
  }
  return { name, compliments, context };
}

async function saveCompliments(userId: string, { name, compliments, context }: ScreenshotResult) {
  const matches = await findPeopleByExactName(userId, name);
  if (matches.length > 1)
    throw new ScreenshotError("Multiple contacts have this name. Please specify a unique contact.");
  const [existing] = matches;
  const person = existing ?? (await createPerson(userId, name));
  const { error } = await createAdminClient()
    .from("people_compliments")
    .insert(compliments.map((compliment) => ({ user_id: userId, people_id: person.id, compliment, context })));
  if (error) throw new Error("Failed to save compliments");
  return { person, created: !existing };
}

function escapeSlack(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function processScreenshot(userId: string, { text, files }: SlackMessage, token: () => Promise<string>) {
  const verbatim = /verbatim|exact|full|everything|all of it|word for word/i.test(text);
  const image = await downloadScreenshot(files, token);
  const result = parseScreenshotResult(await requestComplimentImage(image, verbatim), text);
  const { person, created } = await saveCompliments(userId, result);
  const { compliments, context } = result;
  const multiple = compliments.length > 1;
  const title = multiple ? `${compliments.length} compliments` : "Compliment";
  const quotes = compliments.map((value, i) => `${multiple ? `${i + 1}. ` : ""}"${escapeSlack(value)}"`).join("\n");
  return (
    `✨ *${title} saved!*${verbatim ? " _(verbatim)_" : ""}\n\n` +
    `*From:* ${escapeSlack(person.name)}${created ? " (new contact added)" : ""}\n` +
    `*Said:*\n${quotes}\n` +
    (context ? `*Context:* ${escapeSlack(context)}` : "")
  );
}
