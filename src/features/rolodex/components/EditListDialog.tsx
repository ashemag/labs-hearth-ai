import { useRef, useState } from "react";
import { Loader2, SmilePlus } from "lucide-react";
import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ListUpdates, RolodexList } from "../types";

interface EditListDialogProps {
    list: RolodexList;
    open: boolean;
    onClose: () => void;
    onSave: (updates: ListUpdates) => Promise<void>;
    onCloseAutoFocus: (event: Event) => void;
}

export default function EditListDialog({ list, open, onClose, onSave, onCloseAutoFocus }: EditListDialogProps) {
    const nameRef = useRef<HTMLInputElement>(null);

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    nameRef.current?.select();
                }}
                onCloseAutoFocus={onCloseAutoFocus}
                className="max-w-sm rounded-2xl border-gray-200 font-inter"
            >
                <DialogHeader>
                    <DialogTitle>Edit list</DialogTitle>
                    <DialogDescription className="sr-only">Change the name or icon of {list.name}.</DialogDescription>
                </DialogHeader>
                <EditListForm nameRef={nameRef} list={list} onClose={onClose} onSave={onSave} />
            </DialogContent>
        </Dialog>
    );
}

// Mounts each time the dialog opens, so a cancelled edit never carries over.
function EditListForm({
    nameRef,
    list,
    onClose,
    onSave,
}: Pick<EditListDialogProps, "list" | "onClose" | "onSave"> & { nameRef: React.RefObject<HTMLInputElement> }) {
    const [name, setName] = useState(list.name);
    const [emoji, setEmoji] = useState(list.emoji);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName || saving) return;
        if (trimmedName === list.name && emoji === list.emoji) return onClose();

        setSaving(true);
        setError(null);
        try {
            await onSave({ name: trimmedName, emoji });
            onClose();
        } catch {
            setError("Couldn’t save your changes. Please try again.");
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
            <div className="grid gap-2">
                <Label htmlFor="list-name" className="text-[13px] text-gray-500">Name</Label>
                <div className="flex gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={emoji ? `Change icon, currently ${emoji}` : "Add an icon"}
                        aria-expanded={pickerOpen}
                        onClick={() => setPickerOpen(!pickerOpen)}
                        className="shrink-0 text-base shadow-none"
                    >
                        {emoji || <SmilePlus className="h-4 w-4 text-gray-500" />}
                    </Button>
                    <Input
                        ref={nameRef}
                        id="list-name"
                        autoComplete="off"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        aria-invalid={!!error}
                        aria-describedby={error ? "list-error" : undefined}
                        className="shadow-none"
                    />
                </div>
                {error && <p id="list-error" role="alert" className="text-[13px] text-red-600">{error}</p>}
            </div>

            {pickerOpen && (
                <div className="grid gap-2">
                    {/* The dialog's scroll lock can't see inside the picker's shadow DOM, so keep these events from it. */}
                    <div
                        onWheel={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                        className="flex h-72 justify-center overflow-hidden rounded-lg border border-gray-200 [&>div]:w-full [&_em-emoji-picker]:h-full [&_em-emoji-picker]:w-full [&_em-emoji-picker]:shadow-none"
                    >
                        <Picker
                            data={data}
                            onEmojiSelect={(selected: { native: string }) => {
                                setEmoji(selected.native);
                                setPickerOpen(false);
                            }}
                            theme="light"
                            previewPosition="none"
                            skinTonePosition="none"
                            dynamicWidth
                        />
                    </div>
                    {emoji && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                setEmoji(null);
                                setPickerOpen(false);
                            }}
                            className="justify-self-start text-gray-500"
                        >
                            Remove icon
                        </Button>
                    )}
                </div>
            )}

            <DialogFooter>
                <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={!name.trim() || saving} className="min-w-[4rem] shadow-none">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : "Save"}
                </Button>
            </DialogFooter>
        </form>
    );
}
