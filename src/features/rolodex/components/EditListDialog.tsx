import { useRef, useState } from "react";
import { Filter, Loader2, SmilePlus } from "lucide-react";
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
import { errorMessage } from "@/features/settings/request";
import { defaultStages, notStartedLabel } from "../funnel";
import type { ListUpdates, RolodexList, StageDraft } from "../types";
import StageFields, { type StageField } from "./StageFields";

interface EditListDialogProps {
    /** Left out to create a funnel. */
    list?: RolodexList;
    open: boolean;
    onClose: () => void;
    onSave: (updates: ListUpdates) => Promise<void>;
    onCloseAutoFocus?: (event: Event) => void;
}

export default function EditListDialog({ list, open, onClose, onSave, onCloseAutoFocus }: EditListDialogProps) {
    const nameRef = useRef<HTMLInputElement>(null);
    const kind = !list || list.stages.length > 0 ? "funnel" : "list";

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent
                onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    nameRef.current?.select();
                }}
                onCloseAutoFocus={onCloseAutoFocus}
                className="max-w-sm rounded-2xl border-gray-200"
            >
                <DialogHeader>
                    <DialogTitle>{list ? `Edit ${kind}` : "New funnel"}</DialogTitle>
                    <DialogDescription className="sr-only">
                        {!list
                            ? "Name the funnel and choose its stages and targets."
                            : kind === "funnel"
                                ? `Change the name, icon, stages and targets of ${list.name}.`
                                : `Change the name or icon of ${list.name}.`}
                    </DialogDescription>
                </DialogHeader>
                <EditListForm nameRef={nameRef} list={list} onClose={onClose} onSave={onSave} />
            </DialogContent>
        </Dialog>
    );
}

function toFields(stages: StageDraft[]): StageField[] {
    return stages.map(({ id, name, target }, key) => ({ key, id, name, target: target ? String(target) : "" }));
}

/** Where people go when their stage is removed, mirroring save_rolodex_list_stages. */
function describeRemovals(list: RolodexList, kept: StageField[]) {
    return list.stages.flatMap((stage, index) => {
        if (kept.some(({ id }) => id === stage.id)) return [];
        const count = Object.values(list.member_stages).filter((id) => id === stage.id).length;
        if (count === 0) return [];
        const earlier = list.stages.slice(0, index).reverse()
            .map(({ id }) => kept.find((field) => field.id === id)?.name.trim())
            .find(Boolean);
        return [`${count === 1 ? "1 person" : `${count} people`} in “${stage.name}” will move back to “${earlier || notStartedLabel}”.`];
    });
}

// Mounts each time the dialog opens, so a cancelled edit never carries over.
function EditListForm({
    nameRef,
    list,
    onClose,
    onSave,
}: Pick<EditListDialogProps, "list" | "onClose" | "onSave"> & { nameRef: React.RefObject<HTMLInputElement> }) {
    const [name, setName] = useState(list?.name ?? "");
    const [emoji, setEmoji] = useState(list?.emoji ?? null);
    const [stages, setStages] = useState<StageField[]>(() => toFields(list ? list.stages : defaultStages));
    const [pickerOpen, setPickerOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const canSave = Boolean(name.trim()) && stages.every((stage) => stage.name.trim());
    const removals = list ? describeRemovals(list, stages) : [];

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        if (!canSave || saving) return;

        const updates: ListUpdates = {};
        if (trimmedName !== list?.name) updates.name = trimmedName;
        if (emoji !== (list?.emoji ?? null)) updates.emoji = emoji;
        const drafts = stages.map(({ id, name, target }): StageDraft => ({
            ...(id === undefined ? {} : { id }),
            name: name.trim(),
            target: Number(target) || null,
        }));
        if (JSON.stringify(drafts) !== JSON.stringify(list?.stages ?? [])) updates.stages = drafts;
        if (Object.keys(updates).length === 0) return onClose();

        setSaving(true);
        setError(null);
        try {
            await onSave(updates);
            onClose();
        } catch (error) {
            setError(errorMessage(error));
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
                        placeholder={list ? undefined : "January curiosity chats"}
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

            {stages.length > 0 ? (
                <StageFields stages={stages} setStages={setStages} />
            ) : (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStages(toFields(defaultStages))}
                    className="-ml-2 justify-self-start text-gray-500"
                >
                    <Filter className="h-3.5 w-3.5" />
                    Turn into a funnel
                </Button>
            )}
            {removals.map((removal) => (
                <p key={removal} role="status" className="text-[13px] text-gray-500">{removal}</p>
            ))}

            <DialogFooter>
                <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={!canSave || saving} className="min-w-[4rem] shadow-none">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : list ? "Save" : "Create"}
                </Button>
            </DialogFooter>
        </form>
    );
}
