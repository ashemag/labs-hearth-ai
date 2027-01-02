"use client";

import { useEffect } from "react";
import type { Contact } from "../types";

interface UseRolodexPageEffectsInput {
    selectedContactId: number | null;
    noteInputRef: React.RefObject<HTMLTextAreaElement>;
    setGeneratingSummaryFor: React.Dispatch<React.SetStateAction<number | null>>;
    setContacts: React.Dispatch<React.SetStateAction<Contact[]>>;
    setSelectedContacts: React.Dispatch<React.SetStateAction<Set<number>>>;
    showTodoSheet: boolean;
    showTodoNameDropdown: boolean;
    todoNameSearchRef: React.RefObject<HTMLDivElement>;
    setShowTodoNameDropdown: React.Dispatch<React.SetStateAction<boolean>>;
    showListDropdownFor: number | null;
    setShowListDropdownFor: React.Dispatch<React.SetStateAction<number | null>>;
}

export function useRolodexPageEffects({
    selectedContactId,
    noteInputRef,
    setGeneratingSummaryFor,
    setContacts,
    setSelectedContacts,
    showTodoSheet,
    showTodoNameDropdown,
    todoNameSearchRef,
    setShowTodoNameDropdown,
    showListDropdownFor,
    setShowListDropdownFor,
}: UseRolodexPageEffectsInput) {
    useEffect(() => {
        if (!selectedContactId) return;

        const timer = setTimeout(() => {
            noteInputRef.current?.focus();
        }, 350);

        setGeneratingSummaryFor(selectedContactId);
        fetch(`/api/rolodex/contacts/${selectedContactId}/generate-summary`, {
            method: "POST",
            credentials: "include",
        })
            .then((res) => res.json())
            .then((data) => {
                if (data.generated && data.note) {
                    setContacts((prev) => prev.map((contact) => {
                        if (contact.id !== selectedContactId) return contact;

                        const noteExists = contact.notes.some((note) => note.id === data.note.id);
                        if (noteExists) return contact;

                        return {
                            ...contact,
                            notes: [data.note, ...contact.notes.filter((note) => note.source_type !== "auto_summary")],
                        };
                    }));
                }
            })
            .catch((err) => console.error("Failed to generate summary:", err))
            .finally(() => setGeneratingSummaryFor(null));

        return () => clearTimeout(timer);
    }, [noteInputRef, selectedContactId, setContacts, setGeneratingSummaryFor]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setSelectedContacts(new Set());
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [setSelectedContacts]);

    useEffect(() => {
        localStorage.setItem("rolodex-todo-sheet-open", showTodoSheet ? "true" : "false");
    }, [showTodoSheet]);

    useEffect(() => {
        if (!showTodoNameDropdown) return;

        const handleClickOutside = (e: MouseEvent) => {
            if (todoNameSearchRef.current && !todoNameSearchRef.current.contains(e.target as Node)) {
                setShowTodoNameDropdown(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [setShowTodoNameDropdown, showTodoNameDropdown, todoNameSearchRef]);

    useEffect(() => {
        if (!showListDropdownFor) return;

        const handleClickOutside = (e: MouseEvent) => {
            const dropdown = document.querySelector('[data-list-dropdown="true"]');
            if (dropdown && dropdown.contains(e.target as Node)) return;
            setShowListDropdownFor(null);
        };

        const timeoutId = setTimeout(() => {
            document.addEventListener("mousedown", handleClickOutside);
        }, 0);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [setShowListDropdownFor, showListDropdownFor]);
}
