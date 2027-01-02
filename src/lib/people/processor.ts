import OpenAI from "openai";
import { getAllPeople } from "./index";
import { executePeopleTool, tools } from "./tools";

export interface ProcessPeopleMessageParams {
  userId: string;
  text: string;
  messageTs?: string;
  channelId?: string;
  parentMessage?: string;
}

export interface ProcessPeopleMessageResult {
  shouldRespond: boolean;
  response?: string;
  toolsExecuted: string[];
  notesCreated: { id: number; note: string }[];
}

/**
 * Process a message using OpenAI agent (user-scoped)
 */
export async function processPeopleMessage(params: ProcessPeopleMessageParams): Promise<ProcessPeopleMessageResult> {
  // Load all people for context
  const allPeople = await getAllPeople(params.userId);
  const peopleList =
    allPeople.length > 0
      ? `\n\nPeople in your contacts database:\n${allPeople.map((p) => `- ${p.name} (ID: ${p.id})`).join("\n")}`
      : "\n\nNo people in your contacts database yet.";

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `You are a helpful assistant that manages a contacts database for tracking people and relationships.

Your capabilities:
1. When someone mentions a person by name who isn't in the database yet, use the add_person_by_name tool to add them
2. When you see notes or information about people, use the add_note_about_person tool to save it
3. When someone shares a compliment or kind words they received from another person, use the add_compliment_from_person tool to save it
4. When someone mentions something they need to do for or about a person, use the add_todo_for_person tool to create a task

Guidelines:
- If you see a person's name who isn't in the contacts database, add them automatically using add_person_by_name
- Extract useful information about people and save it as notes
- When creating notes, stay as close as possible to what the user said. Preserve as many of the user's original words as possible, only lightly editing for clarity when needed.
- Be concise and friendly in your responses
- If someone mentions information about a person (e.g., "John works at Google"), save that as a note
- When responding to a thread, use the parent message as context
- When someone lists touchpoints/interactions with people (e.g., "Called Austin, emailed Sarah, met with John"), save each interaction as a separate note for each person

COMPLIMENTS:
- When the user shares something nice someone said about them, use add_compliment_from_person
- Compliments are praise, kind words, positive feedback, or recognition someone gave TO the user
- Examples: "Sarah said I'm a great engineer", "John complimented my presentation"

TODOS:
- When the user mentions something they need to do for or about a person, use add_todo_for_person
- Look for phrases like "need to", "remind me to", "follow up with", "should", "have to"
- Examples: "need to email John about the project", "remind me to call Sarah"

PARTIAL NAME MATCHING:
- You can use partial names! If someone says "Grace" and only one person has "Grace" in their name, it will match
- If multiple people match, the system will ask for clarification

IMPORTANT: Format your responses using Slack markdown:
- Use *text* for bold (not **text**)
- Use _text_ for italic
- Use • for bullet points

${peopleList}`,
    },
  ];

  // If this is a thread reply, add parent context
  if (params.parentMessage) {
    messages.push({
      role: "user",
      content: `[Context from parent message]: ${params.parentMessage}`,
    });
    messages.push({
      role: "assistant",
      content: "I'll use this context to understand your next message.",
    });
  }

  messages.push({
    role: "user",
    content: params.text,
  });

  const toolsExecuted: string[] = [];
  const notesCreated: { id: number; note: string }[] = [];
  let finalResponse = "";

  try {
    const openai = new OpenAI({ timeout: 30_000, maxRetries: 1 });
    const complete = () => openai.chat.completions.create({ model: "gpt-4o", messages, tools, tool_choice: "auto" });
    let response = await complete();

    let iterations = 0;
    const maxIterations = 5;

    // Tool calling loop
    while (response.choices[0].finish_reason === "tool_calls" && iterations < maxIterations) {
      iterations++;
      const toolCalls = response.choices[0].message.tool_calls;

      if (!toolCalls) break;

      messages.push(response.choices[0].message);

      for (const toolCall of toolCalls) {
        if (toolCall.type !== "function") continue;

        const { name, arguments: args } = toolCall.function;
        toolsExecuted.push(name);
        const { createdNote, ...result } = await executePeopleTool(params, name, args);
        if (createdNote) notesCreated.push(createdNote);

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      }

      response = await complete();
    }

    finalResponse = response.choices[0].message.content || "";
  } catch {
    console.error("[Slack] People agent request failed");
    return {
      shouldRespond: true,
      response: "Sorry, I encountered an error processing your message.",
      toolsExecuted,
      notesCreated,
    };
  }

  return {
    shouldRespond: toolsExecuted.length > 0 || finalResponse.length > 0,
    response: finalResponse || undefined,
    toolsExecuted,
    notesCreated,
  };
}
