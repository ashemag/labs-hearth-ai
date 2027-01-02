import { Check, Loader2, X } from "lucide-react";

interface EditorActionsProps {
    pending: boolean;
    cancel: () => void;
    disabled?: boolean;
    showLabels?: boolean;
}

export function EditorActions({ pending, cancel, disabled, showLabels }: EditorActionsProps) {
    const Icon = pending ? Loader2 : Check;
    return (
        <div className="flex shrink-0 items-center gap-2">
            <button
                type="submit" aria-label="Save" disabled={disabled || pending}
                className={showLabels
                    ? "flex items-center gap-1 rounded-lg bg-gray-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700 disabled:bg-gray-300"
                    : "p-1 text-gray-500 hover:text-gray-700 disabled:text-gray-300"}
            >
                <Icon className={pending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
                {showLabels && "Save"}
            </button>
            <button
                type="button" aria-label="Cancel" disabled={pending} onClick={cancel}
                className="p-1 text-sm text-gray-400 hover:text-gray-600 disabled:opacity-50"
            >
                {showLabels ? "Cancel" : <X className="h-3.5 w-3.5" />}
            </button>
        </div>
    );
}

export function cancelOnEscape(event: React.KeyboardEvent, cancel: () => void) {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
}

// Sheet listens on document. Interactions inside a portal should only dismiss that layer.
export const overlayEvents = {
    onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
    onEscapeKeyDown: (event: KeyboardEvent) => event.stopPropagation(),
};
