import { Eye, EyeOff, Home, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { RolodexList } from "../types";

interface ListMenuProps {
    list: RolodexList;
    onEdit: () => void;
    onDelete: () => void;
    onTogglePin: () => void;
    isDefault: boolean;
    onToggleDefault: () => void;
    isHidden?: boolean;
    onToggleHidden?: () => void;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    className?: string;
}

const item = "gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-gray-900 focus:bg-gray-50 [&>svg]:text-gray-500";

export default function ListMenu({
    list,
    onEdit,
    onDelete,
    onTogglePin,
    isDefault,
    onToggleDefault,
    isHidden,
    onToggleHidden,
    open,
    onOpenChange,
    className,
}: ListMenuProps) {
    return (
        <DropdownMenu open={open} onOpenChange={onOpenChange}>
            <DropdownMenuTrigger
                aria-label={`Options for ${list.name}`}
                className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 outline-none transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-gray-900 data-[state=open]:bg-gray-100 data-[state=open]:text-gray-900",
                    className
                )}
            >
                <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="start"
                collisionPadding={12}
                className="w-56 rounded-xl border-gray-200 p-1.5 shadow-lg shadow-gray-900/5"
            >
                <DropdownMenuItem className={item} onSelect={onEdit}>
                    <Pencil />
                    Edit
                </DropdownMenuItem>
                <DropdownMenuItem className={item} onSelect={onTogglePin}>
                    {list.pinned ? <PinOff /> : <Pin />}
                    {list.pinned ? "Unpin from the top" : "Pin to the top"}
                </DropdownMenuItem>
                <DropdownMenuItem className={item} onSelect={onToggleDefault}>
                    <Home />
                    {isDefault ? "Remove as default view" : "Make default view"}
                </DropdownMenuItem>
                {onToggleHidden && (
                    <DropdownMenuItem className={item} onSelect={onToggleHidden}>
                        {isHidden ? <Eye /> : <EyeOff />}
                        {isHidden ? "Show these people" : "Hide these people"}
                    </DropdownMenuItem>
                )}
                <DropdownMenuSeparator className="mx-2.5 my-1.5 bg-gray-200" />
                <DropdownMenuItem
                    className={cn(item, "text-red-600 focus:bg-red-50 focus:text-red-600 [&>svg]:text-red-600")}
                    onSelect={onDelete}
                >
                    <Trash2 />
                    Delete
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
