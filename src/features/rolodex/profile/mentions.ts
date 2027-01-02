import type { Contact } from "../types";

interface Mention {
    start: number;
    end: number;
    id: number;
}

export interface NoteDraft {
    text: string;
    mentions: Mention[];
}

// Track ranges rather than names so two contacts with the same name stay distinct.
export function readDraft(note = ""): NoteDraft {
    let text = "";
    let offset = 0;
    const mentions: Mention[] = [];
    for (const match of note.matchAll(/@\[([^\]]+)\]\((\d+)\)/g)) {
        text += note.slice(offset, match.index);
        const start = text.length;
        text += "@" + match[1];
        mentions.push({ start, end: text.length, id: Number(match[2]) });
        offset = match.index + match[0].length;
    }
    return { text: text + note.slice(offset), mentions };
}

export function serializeDraft({ text, mentions }: NoteDraft) {
    let result = "";
    let offset = 0;
    for (const { start, end, id } of mentions) {
        const name = text.slice(start + 1, end).replaceAll("]", "］");
        result += text.slice(offset, start) + `@[${name}](${id})`;
        offset = end;
    }
    return (result + text.slice(offset)).trim();
}

/** Keep mentions outside the edited range. Editing a name turns it back into plain text. */
export function editDraft(draft: NoteDraft, text: string, cursor: number): NoteDraft {
    const original = draft.text;
    if (text === original) return draft;
    let start = 0;
    while (start < cursor && original[start] === text[start]) start++;
    let end = original.length;
    const delta = text.length - original.length;
    while (end > start && end + delta > cursor && original[end - 1] === text[end + delta - 1]) end--;

    const mentions: Mention[] = [];
    for (const mention of draft.mentions) {
        if (mention.end <= start) mentions.push(mention);
        else if (mention.start >= end) {
            mentions.push({ ...mention, start: mention.start + delta, end: mention.end + delta });
        }
    }
    return { text, mentions };
}

export function mentionAt(text: string, cursor: number) {
    const match = text.slice(0, cursor).match(/(?:^|[^\p{L}\p{N}_.@-])@([\p{L}\p{M}\p{N}_'-]*)$/u);
    if (!match) return null;
    return { start: cursor - match[1].length - 1, end: cursor, query: match[1].toLowerCase() };
}

export function insertMention(
    draft: NoteDraft,
    { start, end }: { start: number; end: number },
    contact: Pick<Contact, "name" | "id">
) {
    const display = "@" + contact.name;
    const suffix = draft.text.slice(end);
    const separator = /^\s/.test(suffix) ? "" : " ";
    const cursor = start + display.length + separator.length;
    const next = editDraft(draft, draft.text.slice(0, start) + display + separator + suffix, cursor);
    const mention = { start, end: start + display.length, id: contact.id };
    const mentions = [...next.mentions.filter((item) => item.start !== start), mention].sort((a, b) => a.start - b.start);
    return { draft: { text: next.text, mentions }, cursor };
}
