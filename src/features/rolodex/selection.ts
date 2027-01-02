/** Range selection follows the current visual order, including reversed ranges. */
export function extendSelection(selected: Set<number>, id: number, orderedIds: number[]) {
    const anchor = Array.from(selected).at(-1);
    const start = anchor === undefined ? -1 : orderedIds.indexOf(anchor);
    const end = orderedIds.indexOf(id);
    if (start < 0 || end < 0) return new Set([id]);
    return new Set([...selected, ...orderedIds.slice(Math.min(start, end), Math.max(start, end) + 1)]);
}

export function toggleSelection(selected: Set<number>, id: number) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    return next;
}
