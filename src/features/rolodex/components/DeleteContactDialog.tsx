import { useState } from "react";
import { toast } from "sonner";
import {
    AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { errorMessage, requestJson } from "@/lib/request";
import type { Contact } from "../types";

interface DeleteContactDialogProps {
    contact: Pick<Contact, "id" | "name">;
    onClose: () => void;
    onDeleted: (id: number) => void;
}

export default function DeleteContactDialog({ contact, onClose, onDeleted }: DeleteContactDialogProps) {
    const [pending, setPending] = useState(false);

    async function confirmDelete() {
        if (pending) return;
        setPending(true);
        try {
            await requestJson("/api/rolodex/contacts?id=" + contact.id, "DELETE");
            onDeleted(contact.id);
            onClose();
        } catch (error) {
            toast.error(errorMessage(error));
            setPending(false);
        }
    }

    return (
        <AlertDialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
            <AlertDialogContent className="max-w-sm rounded-xl bg-white dark:bg-gray-900">
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete contact</AlertDialogTitle>
                    <AlertDialogDescription>
                        Are you sure you want to delete <strong>{contact.name}</strong>? This action cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
                    <button
                        type="button"
                        onClick={confirmDelete}
                        disabled={pending}
                        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:bg-red-400"
                    >
                        {pending ? "Deleting…" : "Delete"}
                    </button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
