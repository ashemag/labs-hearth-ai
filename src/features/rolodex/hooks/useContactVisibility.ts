import { useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, requestJson } from "@/lib/request";
import type { Contact } from "../types";

export function useContactVisibility(
    setContacts: React.Dispatch<React.SetStateAction<Contact[]>>,
    onHidden: (id: number) => void,
) {
    const pending = useRef(new Set<number>());
    const [busy, setBusy] = useState(new Set<number>());

    async function setHidden({ id, name }: Pick<Contact, "id" | "name">, hidden: boolean) {
        if (pending.current.has(id)) return;
        pending.current.add(id);
        setBusy(new Set(pending.current));
        try {
            await requestJson("/api/rolodex/update", "PATCH", { people_id: id, hidden });
            setContacts((contacts) => contacts.map((person) => person.id === id ? { ...person, hidden } : person));
            if (hidden) {
                onHidden(id);
                toast(name + " hidden as negative", {
                    duration: 5000,
                    action: { label: "Undo", onClick: () => setHidden({ id, name }, false) },
                });
            }
        } catch (error) {
            toast.error(errorMessage(error));
        } finally {
            pending.current.delete(id);
            setBusy(new Set(pending.current));
        }
    }

    return { busy, toggleVisibility: (contact: Contact) => setHidden(contact, !contact.hidden) };
}
