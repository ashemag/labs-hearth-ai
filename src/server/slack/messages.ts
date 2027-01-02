import { processPeopleMessage } from "@/lib/people/processor";
import { createMessageClient } from "@/lib/slack/api";
import { getSlackMessageOwner } from "@/lib/slack/token-manager";
import { createAdminClient } from "@/lib/supabase/admin";
import { processScreenshot } from "./compliments";
import { ScreenshotError } from "./files";
import type { SlackMessage } from "./webhook";

async function embedNotes(userId: string, notes: { id: number; note: string }[]) {
  if (!notes.length) return;
  const { updateNoteEmbedding } = await import("@/server/rolodex/notes");
  const db = createAdminClient();
  await Promise.all(notes.map(({ id, note }) => updateNoteEmbedding(db, userId, id, note)));
}

export async function dispatchSlackMessage(message: SlackMessage, delivery: "accepted" | "limited") {
  const { teamId, channel, timestamp, threadTs, text, files } = message;
  const userId = await getSlackMessageOwner(teamId, message.sender);
  if (!userId) return;

  const client = createMessageClient(teamId, channel, timestamp);
  if (delivery === "limited") {
    await client.addReaction("warning");
    return;
  }

  const screenshot = files.length > 0 && /compliment/i.test(text);
  const pending = screenshot ? "eyes" : "thought_balloon";
  await client.addReaction(pending);
  let notes: { id: number; note: string }[] = [];
  try {
    if (screenshot) {
      const reply = await processScreenshot(userId, message, client.token);
      await client.addReaction("white_check_mark");
      await client.addReaction("sparkles");
      await client.reply(reply);
    } else {
      const result = await processPeopleMessage({
        userId,
        text,
        channelId: channel,
        messageTs: timestamp,
        parentMessage: threadTs ? await client.parentText(threadTs) : undefined,
      });
      notes = result.notesCreated;
      if ((result.shouldRespond && result.response) || result.toolsExecuted.length) {
        await client.addReaction("white_check_mark");
      }
      if (result.shouldRespond && result.response) await client.reply(result.response, threadTs);
    }
  } catch (error) {
    if (!(error instanceof ScreenshotError)) console.error("[Slack] Message processing failed");
    const reason =
      error instanceof ScreenshotError
        ? error.message
        : screenshot
          ? "Error processing screenshot. Please try again."
          : "Sorry, I encountered an error processing your message.";
    await client.addReaction("x");
    await client.reply(`❌ ${reason}`, screenshot ? timestamp : threadTs);
  } finally {
    await client.removeReaction(pending);
  }

  // This entire task runs in waitUntil. Embedding failures must not undo a successful Slack reply.
  await embedNotes(userId, notes).catch(() => console.error("[Slack] Note embedding failed"));
}
