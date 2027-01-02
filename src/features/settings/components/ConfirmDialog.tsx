import type { ReactNode } from "react";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { settingsTheme } from "../theme";

interface ConfirmDialogProps {
    /** The button that opens the dialog. */
    children: ReactNode;
    title: string;
    description: string;
    action: string;
    onConfirm: () => void;
}

export default function ConfirmDialog({ children, title, description, action, onConfirm }: ConfirmDialogProps) {
    return (
        <AlertDialog>
            <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
            <AlertDialogContent className={cn(settingsTheme, "max-w-sm rounded-xl border-0 p-4 ring-1 ring-foreground/10")}>
                <AlertDialogHeader>
                    <AlertDialogTitle className="font-medium tracking-normal">{title}</AlertDialogTitle>
                    <AlertDialogDescription>{description}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={onConfirm}>
                        {action}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
