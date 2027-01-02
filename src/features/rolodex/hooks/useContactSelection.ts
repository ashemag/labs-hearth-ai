import { useCallback, useEffect, useMemo, useState } from "react";
import type { ActiveList, ContactGroup } from "../grouping";
import { extendSelection, toggleSelection } from "../selection";
import type { ContextMenuState } from "../types";

export function useContactSelection(activeList: ActiveList, groups: ContactGroup[], onOpen: (id: number) => void) {
    const [selection, setSelection] = useState(new Set<number>());
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
    const clearSelection = useCallback(() => {
        setSelection(new Set());
        setContextMenu(null);
    }, []);

    // Never apply a bulk action to someone who has left this view.
    const visible = useMemo(() => new Set(groups.flatMap((group) => group.contacts.map((c) => c.id))), [groups]);
    useEffect(() => {
        setSelection((current) => {
            const ids = Array.from(current).filter((id) => visible.has(id));
            return ids.length === current.size ? current : new Set(ids);
        });
        setContextMenu((menu) => menu && visible.has(menu.contactId) ? menu : null);
    }, [visible]);

    useEffect(clearSelection, [activeList, clearSelection]);
    useEffect(() => {
        if (!selection.size) return;
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") clearSelection();
        }
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [selection.size, clearSelection]);

    const onRowClick = useCallback((id: number, event: React.MouseEvent, orderedIds: number[]) => {
        if (event.metaKey || event.ctrlKey) {
            event.preventDefault();
            setSelection((current) => toggleSelection(current, id));
        } else if (event.shiftKey && selection.size) {
            event.preventDefault();
            setSelection((current) => extendSelection(current, id, orderedIds));
        } else {
            clearSelection();
            if (selection.size <= 1) onOpen(id);
        }
    }, [clearSelection, onOpen, selection.size]);

    const onRowMenu = useCallback((contactId: number, event: React.MouseEvent) => {
        event.preventDefault();
        setSelection((current) => current.has(contactId) ? current : new Set([contactId]));
        if (event.detail === 0 && !event.clientX && !event.clientY) {
            const rect = event.currentTarget.getBoundingClientRect();
            setContextMenu({ x: rect.left, y: rect.bottom, contactId });
        } else {
            setContextMenu({ x: event.clientX, y: event.clientY, contactId });
        }
    }, []);

    return { selectedContacts: selection, clearSelection, onRowClick, onRowMenu, contextMenu, closeMenu: () => setContextMenu(null) };
}
