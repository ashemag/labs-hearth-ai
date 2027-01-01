import { extractCity, normalizeLocation } from "@/lib/location/normalize";
import { contactMatchesSearchQuery } from "./search";
import type { Contact, RolodexList } from "./types";

export type ActiveList = number | "all" | "curated";
export type GroupMode = "recent" | "list" | "place" | "name";

export const GROUP_MODES: { value: GroupMode; label: string }[] = [
    { value: "recent", label: "Recent" },
    { value: "list", label: "List" },
    { value: "place", label: "Place" },
    { value: "name", label: "Name" },
];

export interface ContactGroup {
    key: string;
    label: string;
    contacts: Contact[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getContactLocation(contact: Contact) {
    return contact.custom_location || contact.x_profile?.location || contact.linkedin_profile?.location || null;
}

export function getContactDescription(contact: Contact) {
    return contact.custom_bio || contact.x_profile?.bio || contact.linkedin_profile?.headline
        || (contact.x_profile ? `@${contact.x_profile.username}` : null);
}

export function getLatestNote(contact: Contact) {
    return contact.notes.find((note) => !note.note.includes("LinkedIn Profile Import")) || null;
}

/** When something last happened with this person, falling back to when they were added. */
export function getLastActivity(contact: Contact) {
    const times = [contact.last_touchpoint, getLatestNote(contact)?.created_at, contact.created_at]
        .filter((date): date is string => Boolean(date))
        .map((date) => new Date(date).getTime())
        .filter(Number.isFinite);
    return times.length > 0 ? Math.max(...times) : 0;
}

export function getVisibleContacts({
    contacts,
    lists,
    activeList,
    hiddenListIds,
    showHiddenContacts,
    searchQuery,
}: {
    contacts: Contact[];
    lists: RolodexList[];
    activeList: ActiveList;
    hiddenListIds: Set<number>;
    showHiddenContacts: boolean;
    searchQuery: string;
}) {
    const activeMemberIds = typeof activeList === "number"
        ? new Set(lists.find((list) => list.id === activeList)?.member_ids || [])
        : null;
    const hiddenMemberIds = new Set(
        lists.filter((list) => hiddenListIds.has(list.id)).flatMap((list) => list.member_ids)
    );

    return contacts.filter((contact) => {
        if (contact.hidden && !showHiddenContacts) return false;
        if (activeList === "curated" && contact.notes.length === 0) return false;
        if (activeMemberIds && !activeMemberIds.has(contact.id)) return false;
        if (hiddenMemberIds.has(contact.id)) return false;
        return contactMatchesSearchQuery(contact, searchQuery);
    });
}

function groupByRecency(contacts: Contact[], now: Date): ContactGroup[] {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const buckets = [
        { key: "week", label: "Past week", since: today - 6 * DAY_MS },
        { key: "month", label: "Past month", since: today - 30 * DAY_MS },
        { key: "quarter", label: "Past three months", since: today - 91 * DAY_MS },
        { key: "year", label: "Past year", since: today - 364 * DAY_MS },
        { key: "older", label: "Over a year ago", since: -Infinity },
    ].map((bucket) => ({ ...bucket, contacts: [] as Contact[] }));

    contacts.forEach((contact) => {
        const lastActivity = getLastActivity(contact);
        buckets.find((bucket) => lastActivity >= bucket.since)?.contacts.push(contact);
    });
    return buckets;
}

function groupByList(contacts: Contact[], lists: RolodexList[], activeList: ActiveList): ContactGroup[] {
    const shownLists = typeof activeList === "number"
        ? lists.filter((list) => list.id === activeList)
        : [...lists].sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const listed = new Set<number>();
    const groups = shownLists.map((list) => {
        const memberIds = new Set(list.member_ids);
        const members = contacts.filter((contact) => memberIds.has(contact.id));
        members.forEach((contact) => listed.add(contact.id));
        return {
            key: `list-${list.id}`,
            label: list.emoji ? `${list.emoji} ${list.name}` : list.name,
            contacts: members,
        };
    });
    return [
        ...groups,
        { key: "unlisted", label: "Not in a list", contacts: contacts.filter((contact) => !listed.has(contact.id)) },
    ];
}

function groupByPlace(contacts: Contact[]): ContactGroup[] {
    const cities = new Map<string, ContactGroup>();
    const unknown: Contact[] = [];

    contacts.forEach((contact) => {
        const city = extractCity(normalizeLocation(getContactLocation(contact)));
        if (!city) {
            unknown.push(contact);
            return;
        }
        const key = city.toLowerCase();
        const group = cities.get(key) || { key: `place-${key}`, label: city, contacts: [] };
        group.contacts.push(contact);
        cities.set(key, group);
    });

    const groups = [...cities.values()];
    const elsewhere = new Set(groups.filter((group) => group.contacts.length === 1).map((group) => group.contacts[0]));
    return [
        ...groups
            .filter((group) => group.contacts.length > 1)
            .sort((a, b) => b.contacts.length - a.contacts.length || a.label.localeCompare(b.label)),
        // One-person cities share a group, so the page isn't a column of single rows.
        { key: "elsewhere", label: "Elsewhere", contacts: contacts.filter((contact) => elsewhere.has(contact)) },
        { key: "no-place", label: "No place yet", contacts: unknown },
    ];
}

function groupByName(contacts: Contact[]): ContactGroup[] {
    const letters = new Map<string, ContactGroup>();
    [...contacts]
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach((contact) => {
            const initial = contact.name.trim().normalize("NFKD").charAt(0).toUpperCase();
            const label = /\p{L}/u.test(initial) ? initial : "#";
            const group = letters.get(label) || { key: `name-${label}`, label, contacts: [] };
            group.contacts.push(contact);
            letters.set(label, group);
        });
    return [...letters.values()];
}

export function groupContacts(
    contacts: Contact[],
    mode: GroupMode,
    lists: RolodexList[],
    activeList: ActiveList,
    now = new Date()
): ContactGroup[] {
    const activity = new Map(contacts.map((contact) => [contact.id, getLastActivity(contact)]));
    const sorted = [...contacts].sort((a, b) => activity.get(b.id)! - activity.get(a.id)!);
    const groups = mode === "list" ? groupByList(sorted, lists, activeList)
        : mode === "place" ? groupByPlace(sorted)
            : mode === "name" ? groupByName(sorted)
                : groupByRecency(sorted, now);
    return groups.filter((group) => group.contacts.length > 0);
}
