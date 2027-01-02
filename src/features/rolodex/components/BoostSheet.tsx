import { useMemo, useState } from "react";
import Image from "next/image";
import { ImagePlus, PanelRightClose, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/Sheet";
import { errorMessage, requestJson } from "@/lib/request";
import { buildBoostFeed } from "../boost";
import type { Contact, StandaloneCompliment } from "../types";
import BoostForm from "./BoostForm";

interface BoostSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    contacts: Contact[];
    standaloneCompliments: StandaloneCompliment[];
    setStandaloneCompliments: React.Dispatch<React.SetStateAction<StandaloneCompliment[]>>;
    onNavigateToContact: (id: number) => void;
}

export default function BoostSheet({
    open, onOpenChange, contacts, standaloneCompliments, setStandaloneCompliments, onNavigateToContact,
}: BoostSheetProps) {
    const [adding, setAdding] = useState(false);
    const [image, setImage] = useState<File | null>(null);
    const [dragging, setDragging] = useState(false);
    const feed = useMemo(() => buildBoostFeed(contacts, standaloneCompliments),
        [contacts, standaloneCompliments]);

    function clear() {
        setImage(null);
        setAdding(false);
        setDragging(false);
    }

    function close() {
        clear();
        onOpenChange(false);
    }

    function attach(file: File | null) {
        if (file && (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
            toast.error("Choose a JPEG, PNG, WebP, or GIF up to 5 MB.");
            return;
        }
        setImage(file);
        setAdding(true);
    }

    async function deleteStandalone(id: number) {
        try {
            await requestJson("/api/rolodex/compliments?id=" + id, "DELETE");
            setStandaloneCompliments((items) => items.filter((item) => item.id !== id));
        } catch (error) {
            toast.error(errorMessage(error));
        }
    }

    return (
        <Sheet open={open} onOpenChange={close}>
            <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                    <button
                        onClick={close}
                        className="p-1 -ml-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        aria-label="Collapse panel"
                    >
                        <PanelRightClose className="h-5 w-5" />
                    </button>
                    <Sparkles className="h-5 w-5 text-gray-500 dark:text-gray-400" />
                    Confidence Boost
                    <button
                        onClick={() => adding ? clear() : setAdding(true)}
                        className="ml-auto p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        aria-label="Add compliment"
                    >
                        {adding ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </button>
                </SheetTitle>
                <SheetDescription>
                    {feed.length} compliments collected
                </SheetDescription>
            </SheetHeader>
            <SheetContent className="p-4">
                <div
                    className="relative"
                    onPaste={(event) => {
                        const file = event.clipboardData.files[0];
                        if (!file) return;
                        event.preventDefault();
                        attach(file);
                    }}
                    onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                        event.preventDefault();
                        setDragging(false);
                        if (event.dataTransfer.files[0]) attach(event.dataTransfer.files[0]);
                    }}
                >
                    {/* Drag overlay */}
                    {dragging && (
                        <div className="absolute inset-0 z-50 bg-gray-900/5 border-2 border-dashed border-gray-900 rounded-xl flex items-center justify-center pointer-events-none">
                            <div className="text-center">
                                <ImagePlus className="h-8 w-8 text-gray-900 mx-auto mb-2" />
                                <p className="text-sm font-medium text-gray-900">Drop screenshot here</p>
                            </div>
                        </div>
                    )}
                    {adding && (
                        <BoostForm
                            image={image}
                            onImage={attach}
                            onCancel={clear}
                            onSaved={(item) => {
                                setStandaloneCompliments((items) => [item, ...items.filter((c) => c.id !== item.id)]);
                                clear();
                            }}
                        />
                    )}
                    {!feed.length && !adding && (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                            <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                                <Sparkles className="h-8 w-8 text-gray-400 dark:text-gray-500" />
                            </div>
                            <h3 className="text-lg font-medium tracking-tight text-gray-900 dark:text-white mb-2">
                                No compliments yet
                            </h3>
                            <p className="text-sm text-gray-500 dark:text-gray-400 max-w-[240px]">
                                Paste a screenshot or type kind words people have said to you.
                            </p>
                        </div>
                    )}
                    <BoostFeed items={feed} onDelete={deleteStandalone} onOpen={(id) => {
                        close();
                        onNavigateToContact(id);
                    }} />
                </div>
            </SheetContent>
        </Sheet>
    );
}

function BoostFeed({ items, onDelete, onOpen }: {
    items: ReturnType<typeof buildBoostFeed>;
    onDelete: (id: number) => void;
    onOpen: (id: number) => void;
}) {
    return (
        <div className="space-y-3">
            {items.map(comp => (
                <div
                    key={`${comp.contactId ? 'c' : 's'}-${comp.id}`}
                    className="group bg-gray-50 dark:bg-gray-800/50 rounded-xl p-4 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                    onClick={() => { if (comp.contactId) onOpen(comp.contactId); }}
                    role={comp.contactId ? "button" : undefined}
                    tabIndex={comp.contactId ? 0 : undefined}
                    onKeyDown={(event) => {
                        if (comp.contactId && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            onOpen(comp.contactId);
                        }
                    }}
                >
                    <div className="flex items-start gap-3">
                        {comp.sourceName && (
                            comp.profileImage ? (
                                <Image
                                    src={comp.profileImage}
                                    alt={comp.sourceName}
                                    width={36}
                                    height={36}
                                    unoptimized
                                    className="rounded-full flex-shrink-0"
                                />
                            ) : (
                                <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">
                                    <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                                        {comp.sourceName.charAt(0).toUpperCase()}
                                    </span>
                                </div>
                            )
                        )}
                        <div className="flex-1 min-w-0">
                            {comp.sourceName && (
                                <p className="text-sm font-medium text-gray-900 dark:text-white mb-0.5">
                                    {comp.sourceName}
                                </p>
                            )}
                            {comp.compliment && (
                                <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                                    &ldquo;{comp.compliment}&rdquo;
                                </p>
                            )}
                            <div className="flex items-center gap-2 mt-2">
                                {comp.context && (
                                    <span className="text-xs text-gray-600 dark:text-gray-400 bg-gray-200/70 dark:bg-gray-700/50 px-2 py-0.5 rounded-full">
                                        {comp.context}
                                    </span>
                                )}
                                <span className="text-xs text-gray-400 dark:text-gray-500">
                                    {new Date(comp.received_at || comp.created_at).toLocaleDateString("en-US", {
                                        month: "short",
                                        day: "numeric",
                                        year: new Date(comp.received_at || comp.created_at).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
                                    })}
                                </span>
                                {!comp.contactId && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onDelete(comp.id);
                                        }}
                                        className="ml-auto opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-500 transition-all"
                                        aria-label="Delete compliment"
                                    >
                                        <Trash2 className="h-3 w-3" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
