import { requestJson } from "@/lib/request";
import type { Contact, StandaloneCompliment, Todo } from "./types";

interface Collections {
    contacts: Contact[];
    todos: Todo[];
    locations: string[];
    compliments: StandaloneCompliment[];
}

export type Resource = keyof Collections;

async function read<K extends Resource>(key: K, signal: AbortSignal, query = ""): Promise<Collections[K]> {
    const data = await requestJson<Pick<Collections, K>>("/api/rolodex/" + key + query, "GET", undefined, signal);
    if (!Array.isArray(data[key])) throw new Error("Invalid collection response");
    return data[key];
}

export async function readContacts(signal: AbortSignal) {
    const size = 500;
    const people = new Map<number, Contact>();
    for (let offset = 0; ; offset += size) {
        signal.throwIfAborted();
        const page = await read("contacts", signal, "?limit=" + size + "&offset=" + offset);
        const before = people.size;
        for (const contact of page) people.set(contact.id, contact);
        if (page.length < size) return Array.from(people.values());
        if (before === people.size) throw new Error("Contact pagination did not advance");
    }
}

export const loaders = {
    contacts: readContacts,
    todos: (signal: AbortSignal) => read("todos", signal),
    locations: (signal: AbortSignal) => read("locations", signal),
    compliments: (signal: AbortSignal) => read("compliments", signal),
};
