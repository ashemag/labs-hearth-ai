import Link from "next/link";
import { errorMessage } from "@/lib/request";
import { getXUsername, type PersonEntry } from "../funnel";
import type { Contact } from "../types";

export type AddPersonResult = { ok: true } | { ok: false; error: React.ReactNode; stop?: boolean };

export type AddPerson = (entry: PersonEntry, listId?: number) => Promise<AddPersonResult>;

export function lookupError(status: number, message: string) {
    if (status !== 428) return message;
    return (
        <>
            Add your X Bearer Token in{" "}
            <Link href="/app/settings?tab=x" className="underline underline-offset-2">
                Settings → X API
            </Link>{" "}
            to use X lookups.
        </>
    );
}

interface ContactCreationOptions {
    contacts: Contact[];
    setContacts: React.Dispatch<React.SetStateAction<Contact[]>>;
    fetchContacts: () => Promise<void>;
    addMember: (listId: number, contactId: number) => Promise<void>;
}

export function useContactCreation({ contacts, setContacts, fetchContacts, addMember }: ContactCreationOptions) {
    const addContactToFunnel = async (listId: number, contactId: number): Promise<AddPersonResult> => {
        try {
            await addMember(listId, contactId);
            return { ok: true };
        } catch (error) {
            return { ok: false, error: errorMessage(error) };
        }
    };

    // Manual creation and Discover surface duplicates. Funnel imports reuse them.
    const addPerson: AddPerson = async ({ kind, text }, listId) => {
        if (listId) {
            const username = kind === "profile" ? getXUsername(text) : null;
            const existing = contacts.find((contact) => kind === "name"
                ? contact.name.trim().toLowerCase() === text.toLowerCase()
                : username && contact.x_profile?.username.toLowerCase() === username);
            if (existing) return addContactToFunnel(listId, existing.id);
        }

        try {
            const response = await fetch("/api/rolodex/contacts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify(kind === "profile" ? { handle: text } : { name: text }),
            });
            const data = await response.json();
            if (listId && response.status === 409 && data.contact_id) {
                const result = await addContactToFunnel(listId, data.contact_id);
                await fetchContacts();
                return result;
            }
            if (!response.ok) {
                return {
                    ok: false,
                    error: lookupError(response.status, data.error || "Couldn’t add contact. Please try again."),
                    // Don't use more provider quota with an invalid token or after a rate limit.
                    stop: [401, 402, 403, 422, 428, 429, 503].includes(response.status),
                };
            }
            const contact: Contact = data.contact;
            const id = contact.id;
            setContacts((prev) => [contact, ...prev.filter((person) => person.id !== id)]);
            return listId ? addContactToFunnel(listId, id) : { ok: true };
        } catch {
            return { ok: false, error: "Couldn’t add contact. Please try again.", stop: true };
        }
    };

    return { addPerson, addContactToFunnel };
}
