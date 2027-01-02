import { useState } from "react";
import { X, Loader2, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { AddPerson } from "../hooks/useContactCreation";

interface AddContactModalProps {
    addPerson: AddPerson;
    onClose: () => void;
}

export default function AddContactModal({ addPerson, onClose }: AddContactModalProps) {
    const [addMode, setAddMode] = useState<"social" | "name">("social");
    const [addHandle, setAddHandle] = useState("");
    const [addName, setAddName] = useState("");
    const [addLoading, setAddLoading] = useState(false);
    const [addError, setAddError] = useState<React.ReactNode>(null);

    const handleAddContact = async (e: React.FormEvent) => {
        e.preventDefault();

        const isSocialMode = addMode === "social";
        const value = isSocialMode ? addHandle.trim() : addName.trim();
        if (addLoading || !value) return;

        setAddLoading(true);
        setAddError(null);

        const result = await addPerson({ kind: isSocialMode ? "profile" : "name", text: value });
        setAddLoading(false);
        if (!result.ok) return setAddError(result.error);
        onClose();
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !addLoading) onClose(); }}>
            <DialogContent aria-describedby={undefined} className="block max-w-md rounded-2xl bg-white shadow-2xl dark:bg-gray-900">
                <div className="flex items-center justify-between mb-6">
                    <DialogTitle className="text-lg font-semibold tracking-tight text-gray-900 dark:text-white">
                        Add Contact
                    </DialogTitle>
                    <button
                        aria-label="Close Add Contact"
                        disabled={addLoading}
                        onClick={onClose}
                        className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Mode Toggle */}
                <div className="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-lg mb-4">
                    <button
                        type="button"
                        disabled={addLoading}
                        onClick={() => { setAddMode("social"); setAddError(null); }}
                        className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${addMode === "social"
                            ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                            : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                            }`}
                    >
                        Import from Social
                    </button>
                    <button
                        type="button"
                        disabled={addLoading}
                        onClick={() => { setAddMode("name"); setAddError(null); }}
                        className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${addMode === "name"
                            ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                            : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                            }`}
                    >
                        Add by Name
                    </button>
                </div>

                <form onSubmit={handleAddContact}>
                    {addMode === "social" ? (
                        <div className="mb-4">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                X Handle, X URL, or LinkedIn URL
                            </label>
                            <input
                                autoFocus
                                type="text"
                                value={addHandle}
                                onChange={(e) => setAddHandle(e.target.value)}
                                placeholder="@username, x.com/..., or linkedin.com/in/..."
                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:border-transparent"
                            />
                            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                                Imports profile photo and bio automatically
                            </p>
                        </div>
                    ) : (
                        <div className="mb-4">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                Contact Name
                            </label>
                            <input
                                type="text"
                                value={addName}
                                onChange={(e) => setAddName(e.target.value)}
                                placeholder="John Doe"
                                autoFocus
                                className="w-full px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-600 focus:border-transparent"
                            />
                            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                                Add a contact without a social profile. You can link one later.
                            </p>
                        </div>
                    )}

                    {addError && (
                        <p role="alert" className="text-sm text-red-500 mb-4">{addError}</p>
                    )}

                    <button
                        type="submit"
                        disabled={addLoading || (addMode === "social" ? !addHandle.trim() : !addName.trim())}
                        className="w-full py-3 bg-gray-600 hover:bg-gray-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                        {addLoading ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                {addMode === "social" ? "Loading profile..." : "Creating..."}
                            </>
                        ) : (
                            <>
                                <Plus className="h-4 w-4" />
                                Add Contact
                            </>
                        )}
                    </button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
