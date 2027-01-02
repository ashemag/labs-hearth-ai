import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { GROUP_MODES, type GroupMode } from "../grouping";

interface ViewMenuProps {
    /** A funnel is always grouped by stage, so the other groupings don't apply. */
    isFunnel: boolean;
    groupMode: GroupMode;
    setGroupMode: (mode: GroupMode) => void;
    showLastNote: boolean;
    setShowLastNote: (show: boolean) => void;
    hiddenCount: number;
    showHiddenContacts: boolean;
    setShowHiddenContacts: (show: boolean) => void;
}

function MenuItem({
    checked,
    onSelect,
    children,
}: {
    checked: boolean;
    onSelect: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            aria-pressed={checked}
            onClick={onSelect}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] text-gray-900 outline-none transition-colors hover:bg-gray-50 focus-visible:bg-gray-50"
        >
            {children}
            {checked && <Check className="h-3.5 w-3.5 text-gray-900" />}
        </button>
    );
}

export default function ViewMenu({
    isFunnel,
    groupMode,
    setGroupMode,
    showLastNote,
    setShowLastNote,
    hiddenCount,
    showHiddenContacts,
    setShowHiddenContacts,
}: ViewMenuProps) {
    return (
        <Popover>
            <PopoverTrigger className="-ml-2.5 flex h-9 self-start sm:-mr-2.5 sm:ml-0 sm:self-auto shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-gray-500 outline-none transition-colors hover:bg-gray-50 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-gray-900 data-[state=open]:bg-gray-50 data-[state=open]:text-gray-900">
                {(isFunnel || groupMode !== "recent") && "Group by"}
                <span className="font-medium text-gray-900">
                    {isFunnel ? "Stage" : GROUP_MODES.find((mode) => mode.value === groupMode)?.label}
                </span>
                <ChevronDown className="h-3.5 w-3.5" />
            </PopoverTrigger>
            <PopoverContent
                align="end"
                className="w-52 rounded-xl border-gray-200 p-1.5 shadow-lg shadow-gray-900/5"
            >
                {!isFunnel && GROUP_MODES.map((mode) => (
                    <MenuItem
                        key={mode.value}
                        checked={mode.value === groupMode}
                        onSelect={() => setGroupMode(mode.value)}
                    >
                        {mode.label}
                    </MenuItem>
                ))}
                {!isFunnel && <div className="mx-2.5 my-1.5 border-t border-gray-200" />}
                <MenuItem checked={showLastNote} onSelect={() => setShowLastNote(!showLastNote)}>
                    Show last note
                </MenuItem>
                {hiddenCount > 0 && (
                    <MenuItem
                        checked={showHiddenContacts}
                        onSelect={() => setShowHiddenContacts(!showHiddenContacts)}
                    >
                        Show {hiddenCount} hidden
                    </MenuItem>
                )}
            </PopoverContent>
        </Popover>
    );
}
