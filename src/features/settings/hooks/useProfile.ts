import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { loadCurrentUser, type CurrentUser } from "@/features/auth/current-user";
import { addEmails } from "../emails";
import { errorMessage, requestJson } from "@/lib/request";

export function useProfile() {
    const [user, setUser] = useState<CurrentUser | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [linkedEmails, setLinkedEmails] = useState<string[] | null>(null);
    const [savingEmails, setSavingEmails] = useState(false);
    const current = useRef<string[] | null>(null);
    const queue = useRef<Promise<void>>(Promise.resolve());

    // Each save replaces the whole list, so run saves in order and only after the saved list has loaded.
    const updateLinkedEmails = useCallback((change: (emails: string[]) => string[]) => {
        const save = queue.current.then(async () => {
            if (!current.current) throw new Error("Your profile has not loaded. Please reload the page.");
            const next = change(current.current);
            if (next.length === current.current.length) return;
            setSavingEmails(true);
            try {
                await requestJson("/api/user/profile", "PATCH", { linked_emails: next });
                current.current = next;
                setLinkedEmails(next);
            } finally {
                setSavingEmails(false);
            }
        });
        queue.current = save.catch(() => {});
        return save;
    }, []);

    useEffect(() => {
        if (loadError) return;
        const controller = new AbortController();
        loadCurrentUser(controller.signal)
            .then(({ user, profile }) => {
                if (controller.signal.aborted) return;
                setUser(user);
                current.current = addEmails([], profile?.linked_emails ?? []);
                setLinkedEmails(current.current);
                updateLinkedEmails(emails => addEmails(emails, [user.email])).catch(error => {
                    toast.error("Could not link your sign-in address", { description: errorMessage(error) });
                });
            })
            .catch(error => {
                if (!controller.signal.aborted) setLoadError(errorMessage(error));
            });
        return () => controller.abort();
    }, [loadError, updateLinkedEmails]);

    const setAvatarUrl = useCallback((customAvatarUrl: string) => {
        setUser(user => (user ? { ...user, customAvatarUrl } : user));
    }, []);

    return { user, setAvatarUrl, linkedEmails, savingEmails, updateLinkedEmails, loadError, retry: () => setLoadError(null) };
}

export type Profile = ReturnType<typeof useProfile>;
