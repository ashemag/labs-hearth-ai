import type { Contact } from "./types";

type Segment = string | { id: number; name: string };

/** Explicit @[name](id) mentions take precedence over legacy plain @names. */
export function createMentionParser(contacts: Pick<Contact, "name" | "id">[]) {
    const names = new Map(contacts.filter((c) => c.name).map((c) => [c.name, c.id]));
    const alternatives = Array.from(names.keys())
        .sort((a, b) => b.length - a.length)
        .map((name) => name.replace(/[.*+?^$()|{}[\]\\]/g, "\\$&"))
        .join("|");
    const explicit = /@\[([^\]]+)\]\((\d+)\)/g;
    const pattern = alternatives
        ? new RegExp(explicit.source + "|@(" + alternatives + ")(?![\\w])", "g")
        : explicit;

    return (text: string): Segment[] => {
        const segments: Segment[] = [];
        let offset = 0;
        for (const match of text.matchAll(pattern)) {
            if (match.index > offset) segments.push(text.slice(offset, match.index));
            const name = match[1] || match[3];
            const id = match[2] ? Number(match[2]) : names.get(name);
            segments.push(id ? { id, name } : name);
            offset = match.index + match[0].length;
        }
        if (offset < text.length) segments.push(text.slice(offset));
        return segments;
    };
}
