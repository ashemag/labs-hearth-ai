import { useCallback, useEffect, useMemo, useState } from "react";
import { createMentionParser } from "../mentions";
import type { Contact } from "../types";

export function useContactNavigation(contacts: Contact[]) {
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const selectedContact = contacts.find((person) => person.id === selectedId);
    const parseMentions = useMemo(() => createMentionParser(contacts), [contacts]);
    const closeProfile = useCallback(() => setSelectedId(null), []);
    const closeIfSelected = useCallback((id: number) => {
        setSelectedId((current) => current === id ? null : current);
    }, []);

    // Search may switch lists in the same render. Scroll after that DOM commit.
    const [scrollTarget, setScrollTarget] = useState<number | null>(null);
    const navigate = useCallback((id: number) => {
        setSelectedId(id);
        setScrollTarget(id);
    }, []);

    useEffect(() => {
        if (!scrollTarget) return;
        const row = document.querySelector('[data-contact-id="' + scrollTarget + '"]');
        row?.scrollIntoView({ behavior: "smooth", block: "center" });
        setScrollTarget(null);
    }, [scrollTarget]);

    const renderNoteWithMentions = useCallback((text: string) => parseMentions(text).map((segment, index) => {
        if (typeof segment === "string") return segment;
        return (
            <button
                key={index}
                type="button"
                onClick={(event) => {
                    event.stopPropagation();
                    navigate(segment.id);
                }}
                className="font-medium text-gray-700 hover:underline dark:text-gray-400"
            >
                {segment.name}
            </button>
        );
    }), [parseMentions, navigate]);

    return { selectedContact, openProfile: setSelectedId, closeProfile, closeIfSelected, navigate, renderNoteWithMentions };
}
