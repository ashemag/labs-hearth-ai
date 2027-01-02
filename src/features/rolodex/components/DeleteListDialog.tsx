import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { RolodexList } from "../types";

interface DeleteListDialogProps {
    list: RolodexList;
    open: boolean;
    onClose: () => void;
    onDelete: () => Promise<void>;
    onCloseAutoFocus: (event: Event) => void;
}

function describe(count: number) {
    if (count === 0) return "This list is empty. Deleting it can’t be undone.";
    const people = count === 1 ? "The 1 person in it stays" : `The ${count} people in it stay`;
    return `${people} in your contacts. Deleting the list can’t be undone.`;
}

export default function DeleteListDialog({ list, open, onClose, onDelete, onCloseAutoFocus }: DeleteListDialogProps) {
    const [deleting, setDeleting] = useState(false);
    const [failed, setFailed] = useState(false);

    const close = () => {
        setFailed(false);
        onClose();
    };

    const handleDelete = async (e: React.MouseEvent) => {
        // Stay open until the server confirms, so a failure is never mistaken for a delete.
        e.preventDefault();
        if (deleting) return;
        setDeleting(true);
        setFailed(false);
        try {
            await onDelete();
            close();
        } catch {
            setFailed(true);
        } finally {
            setDeleting(false);
        }
    };

    return (
        <AlertDialog open={open} onOpenChange={(next) => !next && !deleting && close()}>
            <AlertDialogContent
                onCloseAutoFocus={onCloseAutoFocus}
                className="max-w-sm rounded-2xl border-gray-200 font-inter"
            >
                <AlertDialogHeader>
                    <AlertDialogTitle className="break-words leading-snug">Delete “{list.name}”?</AlertDialogTitle>
                    <AlertDialogDescription>{describe(list.member_count)}</AlertDialogDescription>
                </AlertDialogHeader>
                {failed && (
                    <p role="alert" className="text-[13px] text-red-600">Couldn’t delete this list. Please try again.</p>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting} className="border-0 shadow-none">Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        onClick={handleDelete}
                        disabled={deleting}
                        className="min-w-[5rem] bg-red-600 text-white shadow-none hover:bg-red-700"
                    >
                        {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Deleting" /> : "Delete"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
