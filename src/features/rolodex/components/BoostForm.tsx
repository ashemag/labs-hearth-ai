import { useEffect, useState } from "react";
import Image from "next/image";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, requestJson } from "@/lib/request";
import type { StandaloneCompliment } from "../types";

interface BoostFormProps {
    image: File | null;
    onImage: (file: File | null) => void;
    onCancel: () => void;
    onSaved: (item: StandaloneCompliment) => void;
}

interface Extraction {
    compliments?: string[];
    personName?: string;
    context?: string;
}

export default function BoostForm({ image, onImage, onCancel, onSaved }: BoostFormProps) {
    const [quote, setQuote] = useState("");
    const [source, setSource] = useState("");
    const [context, setContext] = useState("");
    const [saving, setSaving] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [extracting, setExtracting] = useState(false);

    useEffect(() => {
        if (!image) {
            setPreview(null);
            setExtracting(false);
            return;
        }

        const url = URL.createObjectURL(image);
        setPreview(url);
        setExtracting(true);
        const controller = new AbortController();
        const body = new FormData();
        body.append("image", image);
        requestJson<Extraction>("/api/rolodex/compliments/extract", "POST", body, controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                if (result.compliments?.length) setQuote(result.compliments.join(" "));
                if (result.personName) setSource(result.personName);
                if (result.context) setContext(result.context);
            })
            .catch((error) => {
                if (!controller.signal.aborted) toast.error(errorMessage(error));
            })
            .finally(() => {
                if (!controller.signal.aborted) setExtracting(false);
            });

        return () => {
            controller.abort();
            URL.revokeObjectURL(url);
        };
    }, [image]);

    async function save() {
        if (!quote.trim() || saving || extracting) return;
        setSaving(true);
        try {
            const data = await requestJson<{ compliment: StandaloneCompliment }>("/api/rolodex/compliments", "POST", {
                compliment: quote.trim(),
                source_name: source.trim() || null,
                context: context.trim() || null,
            });
            onSaved(data.compliment);
        } catch (error) {
            toast.error(errorMessage(error));
            setSaving(false);
        }
    }

    return (
        <div className="mb-4 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl space-y-2">
            {/* Image preview / drop zone */}
            {preview ? (
                <div className="relative">
                    <Image
                        src={preview}
                        alt="Screenshot preview"
                        width={640}
                        height={360}
                        unoptimized
                        className={`w-full rounded-lg border border-gray-200 dark:border-gray-700 transition-opacity ${extracting ? "opacity-60" : ""}`}
                    />
                    {extracting && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="flex items-center gap-2 bg-black/60 text-white text-xs px-3 py-1.5 rounded-full">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                Extracting text...
                            </div>
                        </div>
                    )}
                    <button
                        aria-label="Remove screenshot"
                        onClick={() => onImage(null)}
                        className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                    >
                        <X className="h-3 w-3" />
                    </button>
                </div>
            ) : (
                <label className="flex flex-col items-center justify-center py-4 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer hover:border-gray-400 hover:bg-gray-100/50 dark:hover:bg-gray-700/30 transition-colors">
                    <ImagePlus className="h-5 w-5 text-gray-400 mb-1" />
                    <span className="text-xs text-gray-400">Drop, paste, or click to add screenshot</span>
                    <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) onImage(file);
                            e.target.value = "";
                        }}
                    />
                </label>
            )}
            <input
                type="text"
                disabled={saving || extracting}
                placeholder="Quote text"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
            />
            <input
                type="text"
                disabled={saving || extracting}
                placeholder="From (optional)"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
            />
            <input
                type="text"
                disabled={saving || extracting}
                placeholder="Context (optional)"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-gray-400"
            />
            <div className="flex justify-end gap-2">
                <button
                    disabled={saving}
                    onClick={onCancel}
                    className="text-xs px-3 py-1.5 rounded-lg text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                    Cancel
                </button>
                <button
                    onClick={save}
                    disabled={!quote.trim() || saving || extracting}
                    className="text-xs px-3 py-1.5 rounded-lg bg-gray-900 text-white hover:bg-gray-700 transition-colors disabled:opacity-40"
                >
                    {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Add"}
                </button>
            </div>
        </div>
    );
}
