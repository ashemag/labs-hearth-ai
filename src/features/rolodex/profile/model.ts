import type { Contact } from "../types";

export type ContactChange = (current: Contact) => Partial<Contact>;
export type UpdateProfile = (change: ContactChange) => void;
export type ProfileProps = { contact: Contact; update: UpdateProfile };
export type ChangeMembership = (listId: number, ids: number[], action: "add" | "remove") => void;

/** Apply changes to the latest copy, even if a different contact has since opened. */
export function updateContact(contacts: Contact[], id: number, change: ContactChange) {
    return contacts.map((current) => current.id === id ? { ...current, ...change(current) } : current);
}

export function appendOnce<T extends { id: number }>(items: T[], item: T) {
    return items.some(({ id }) => id === item.id) ? items : [...items, item];
}

export function addLocation(locations: string[], location: string) {
    const key = location.toLowerCase();
    if (locations.some((place) => place.toLowerCase() === key)) return locations;
    return [...locations, location].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function suggestLocations(locations: string[], input: string) {
    const query = input.trim().toLowerCase();
    if (!query) return [];
    return locations.filter((place) => {
        const label = place.toLowerCase();
        return label.includes(query) && label !== query;
    }).slice(0, 6);
}

export function formatPhone(value: string) {
    return value
        .replace(/^\+?1?(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3")
        .replace(/^\+(\d{1,3})(\d{3})(\d{3})(\d{4})$/, "+$1 ($2) $3-$4");
}

export function websiteHref(input: string) {
    const text = input.trim();
    if (!text || /\s/.test(text)) return null;
    try {
        const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
        return url.href;
    } catch {
        return null;
    }
}
