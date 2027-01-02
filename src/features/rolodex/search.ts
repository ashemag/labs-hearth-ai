import {
    extractCity,
    extractCountry,
    extractRegion,
    normalizeLocation,
} from "@/lib/location/normalize";
import type { Contact } from "./types";

export type ContactSearchIndex = {
    contactId: number;
    text: string;
    compactText: string;
};

export function normalizeSearchText(value: string | null | undefined) {
    return (value || "")
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function addLocationVariants(variants: Set<string>, location: string | null | undefined) {
    const normalized = normalizeLocation(location);
    const source = normalizeSearchText(location);
    const normalizedText = normalizeSearchText(normalized);
    const city = normalizeSearchText(extractCity(normalized));
    const region = normalizeSearchText(extractRegion(normalized));
    const country = normalizeSearchText(extractCountry(normalized));

    [source, normalizedText, city, region, country].forEach((value) => {
        if (value) variants.add(value);
    });

    if (
        normalizedText === "new york ny" ||
        normalizedText === "new york city" ||
        city === "new york" ||
        city === "new york city"
    ) {
        variants.add("nyc");
        variants.add("new york");
        variants.add("new york city");
    }
}

export function createContactSearchIndex(contact: Contact): ContactSearchIndex {
    const xp = contact.x_profile;
    const li = contact.linkedin_profile;
    const values = new Set<string>();

    [
        contact.name,
        xp?.username,
        xp?.display_name,
        xp?.bio,
        li?.headline,
        li?.linkedin_url,
        contact.custom_bio,
        contact.website_url,
        ...contact.notes.map((note) => note.note),
    ].forEach((value) => {
        const normalized = normalizeSearchText(value);
        if (normalized) values.add(normalized);
    });

    addLocationVariants(values, contact.custom_location);
    addLocationVariants(values, xp?.location);
    addLocationVariants(values, li?.location);

    const text = [...values].join(" ");

    return {
        contactId: contact.id,
        text,
        compactText: text.replace(/\s+/g, ""),
    };
}

export function indexContacts(contacts: Contact[]) {
    return contacts.map((contact) => ({
        contact,
        index: createContactSearchIndex(contact),
        lastActivityTime: new Date(contact.notes[0]?.created_at || contact.created_at).getTime(),
    })).sort((a, b) => b.lastActivityTime - a.lastActivityTime);
}

/** Only render the top matches, but include every match when saving a list. */
export function searchContacts(people: ReturnType<typeof indexContacts>, query: string) {
    const results: Contact[] = [];
    const matchedContactIds: number[] = [];
    const text = normalizeSearchText(query);
    const compact = text.replace(/\s+/g, "");

    if (!query.toLowerCase().startsWith("q:") && (text || !query.trim())) {
        for (const { contact, index } of people) {
            if (text && !index.text.includes(text) && !index.compactText.includes(compact)) continue;
            matchedContactIds.push(contact.id);
            if (results.length < 8) results.push(contact);
        }
    }
    return { results, matchedContactIds };
}
