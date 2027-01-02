import { useEffect, useState } from "react";
import { GROUP_MODES, type GroupMode } from "../grouping";

function read(key: string) {
    try {
        return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
    } catch {
        return null;
    }
}

export function useViewPreferences() {
    const [showHiddenContacts, setShowHiddenContacts] = useState(false);
    const [showTodoSheet, setShowTodoSheet] = useState(() => read("rolodex-todo-sheet-open") === "true");
    const [showLastNote, setShowLastNote] = useState(() => read("rolodex-rows-show-last-note") === "true");
    const [groupMode, setGroupMode] = useState<GroupMode>(() => {
        const saved = read("rolodex-group-by");
        return GROUP_MODES.find((mode) => mode.value === saved)?.value || "recent";
    });

    useEffect(() => {
        try {
            localStorage.setItem("rolodex-todo-sheet-open", String(showTodoSheet));
            localStorage.setItem("rolodex-rows-show-last-note", String(showLastNote));
            localStorage.setItem("rolodex-group-by", groupMode);
        } catch {
            // Storage may be disabled. Keep using the current tab's preferences.
        }
    }, [groupMode, showLastNote, showTodoSheet]);

    return {
        showTodoSheet, setShowTodoSheet, showLastNote, setShowLastNote,
        groupMode, setGroupMode, showHiddenContacts, setShowHiddenContacts,
    };
}
