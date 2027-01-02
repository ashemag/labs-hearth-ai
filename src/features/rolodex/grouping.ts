import { extractCity, normalizeLocation } from "@/lib/location/normalize";
import { contactMatchesSearchQuery } from "./search";
import { notStartedLabel } from "./funnel";
import type { Contact, RolodexList } from "./types";

export type ActiveList = number | "all" | "curated";
export type GroupMode = "recent" | "list" | "place" | "name";

export const GROUP_MODES: { value: GroupMode; label: string }[] = [
    { value: "recent", label: "Most recent" },
    { value: "list", label: "List" },
    { value: "place", label: "Place" },
    { value: "name", label: "Name" },
];

export interface ContactGroup {
    key: string;
    /** Null for the ungrouped list, which has no heading. */
    label: string | null;
    contacts: Contact[];
}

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
            .sort((a, b) => b.contacts.length - a.contacts.length || a.label!.localeCompare(b.label!)),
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

/** A funnel's people by stage, with those who have not started first. */
export function groupByStage(contacts: Contact[], funnel: RolodexList): ContactGroup[] {
    return [{ id: null, name: notStartedLabel }, ...funnel.stages]
        .map((stage) => ({
            key: `stage-${funnel.id}-${stage.id ?? "none"}`,
            label: stage.name,
            contacts: contacts.filter((contact) => (funnel.member_stages[contact.id] ?? null) === stage.id),
        }))
        .filter((group) => group.contacts.length > 0);
}

export function sortByActivity(contacts: Contact[]) {
    const activity = new Map(contacts.map((contact) => [contact.id, getLastActivity(contact)]));
    return [...contacts].sort((a, b) => activity.get(b.id)! - activity.get(a.id)!);
}

export function groupContacts(
    contacts: Contact[],
    mode: GroupMode,
    lists: RolodexList[],
    activeList: ActiveList
): ContactGroup[] {
    const sorted = sortByActivity(contacts);
    const groups = mode === "list" ? groupByList(sorted, lists, activeList)
        : mode === "place" ? groupByPlace(sorted)
            : mode === "name" ? groupByName(sorted)
                : [{ key: "recent", label: null, contacts: sorted }];
    return groups.filter((group) => group.contacts.length > 0);
}
