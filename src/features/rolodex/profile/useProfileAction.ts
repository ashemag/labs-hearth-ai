import { useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, requestJson } from "@/lib/request";
import type { Contact } from "../types";
import type { ProfileProps } from "./model";

/** One in-flight mutation per editor. An error leaves the draft open for retry. */
export function useProfileAction() {
    const submitting = useRef(false);
    const [pending, setPending] = useState(false);

    async function run(action: () => Promise<void>, onError?: (error: unknown) => void) {
        if (submitting.current) return;
        submitting.current = true;
        setPending(true);
        try {
            await action();
        } catch (error) {
            if (onError) onError(error);
            else toast.error(errorMessage(error));
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    return { pending, run };
}

type Field = "name" | "custom_bio" | "custom_location" | "hidden";

export async function saveField<K extends Field>(
    { contact, update }: ProfileProps, field: K, value: Contact[K]
) {
    const { person } = await requestJson<{ person: Pick<Contact, K> }>("/api/rolodex/update", "PATCH", {
        people_id: contact.id, [field]: value,
    });
    // Keep a newer edit or realtime value if the original field already changed.
    update((current) => current[field] === contact[field] ? { [field]: person[field] } : {});
    return person[field];
}
