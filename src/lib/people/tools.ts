import type OpenAI from "openai";
import { addPersonNote, addPersonCompliment, addPersonTodo, createPerson, findMatchingPeople } from "./index";
import type { ProcessPeopleMessageParams } from "./processor";

export const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "add_person_by_name",
      description:
        "Add a person to the contacts database using their name. Use this when someone mentions a person who isn't in the database yet.",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "The person's full name (e.g., 'Grace Stayner', 'John Smith')",
          },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_note_about_person",
      description: "Add a note about a person. The person can be identified by their name.",
      parameters: {
        type: "object",
        properties: {
          person_identifier: {
            type: "string",
            description: "The person's name (full or partial)",
          },
          note: {
            type: "string",
            description:
              "The note to add about this person. Keep it as close as possible to the user's original wording and preserve as many of their original words as possible.",
          },
        },
        required: ["person_identifier", "note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_compliment_from_person",
      description:
        "Record a compliment or kind words that someone said about the user. Use this when the user mentions something nice someone said about them.",
      parameters: {
        type: "object",
        properties: {
          person_identifier: {
            type: "string",
            description: "The person's name (who gave the compliment)",
          },
          compliment: {
            type: "string",
            description: "The actual compliment or kind words they said",
          },
          context: {
            type: "string",
            description: "Optional context for where/when the compliment was given",
          },
        },
        required: ["person_identifier", "compliment"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_todo_for_person",
      description:
        "Add a to-do/task related to a person. Use this when the user mentions something they need to do for or regarding someone.",
      parameters: {
        type: "object",
        properties: {
          person_identifier: {
            type: "string",
            description: "The person's name (who the todo is about)",
          },
          task: {
            type: "string",
            description: "The task or action to be done",
          },
          due_date: {
            type: "string",
            description: "Optional due date in YYYY-MM-DD format",
          },
        },
        required: ["person_identifier", "task"],
      },
    },
  },
];

interface ToolResult {
  success: boolean;
  message: string;
  createdNote?: { id: number; note: string };
}

function field(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function executePeopleTool(
  { userId, messageTs, channelId }: ProcessPeopleMessageParams,
  name: string,
  args: string,
): Promise<ToolResult> {
  const invalid = { success: false, message: "Missing or invalid tool arguments." };
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(args);
  } catch {
    return invalid;
  }
  if (!input || typeof input !== "object") return invalid;
  const create = name === "add_person_by_name";
  const identifier = field(create ? input.name : input.person_identifier);
  if (!identifier) return invalid;

  try {
    const matches = await findMatchingPeople(userId, identifier);
    const [person] = matches;
    if (create && matches.length <= 1) {
      if (matches.length === 1) return { success: true, message: `${person.name} is already in your contacts.` };
      const added = await createPerson(userId, identifier);
      return { success: true, message: `Successfully added ${added.name} to contacts!` };
    }
    if (!person) return { success: false, message: `Could not find person: ${identifier}. Please add them first.` };
    if (matches.length > 1) {
      const options = matches.map((p) => `• ${p.name}`).join("\n");
      return {
        success: false,
        message: `The name "${identifier}" matches multiple people. Please be more specific:\n${options}`,
      };
    }

    switch (name) {
      case "add_note_about_person": {
        const text = field(input.note);
        if (!text) return invalid;
        const { id, note } = await addPersonNote(userId, person.id, text, {
          sourceType: "slack",
          sourceMessageTs: messageTs,
          sourceChannel: channelId,
        });
        return { success: true, message: `Added note about ${person.name}`, createdNote: { id, note } };
      }
      case "add_compliment_from_person": {
        const compliment = field(input.compliment);
        if (!compliment) return invalid;
        await addPersonCompliment(userId, person.id, compliment, field(input.context));
        return { success: true, message: `💝 Saved compliment from ${person.name}!` };
      }
      case "add_todo_for_person": {
        const task = field(input.task);
        if (!task) return invalid;
        const dueDate = field(input.due_date);
        await addPersonTodo(userId, person.id, task, dueDate);
        const due = dueDate ? ` (due: ${dueDate})` : "";
        return { success: true, message: `✅ Added todo for ${person.name}: "${task}"${due}` };
      }
      default:
        return invalid;
    }
  } catch {
    // Database errors can include private contact details. Keep them out of the model transcript.
    return { success: false, message: "The change could not be saved. Please try again." };
  }
}
