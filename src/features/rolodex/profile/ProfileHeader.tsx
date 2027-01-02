import Image from "next/image";
import { useRef, useState } from "react";
import { Camera, Eye, EyeOff, Loader2, MoreHorizontal, PanelRightClose, Pencil } from "lucide-react";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/Sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { requestJson } from "@/lib/request";
import { smartCropImageToSquare } from "@/lib/smart-image-crop";
import { formatTimeAgo, getProfileImage } from "../types";
import { EditorActions, cancelOnEscape, overlayEvents } from "./EditorActions";
import type { ProfileProps } from "./model";
import { saveField, useProfileAction } from "./useProfileAction";

function Avatar({ contact, update }: ProfileProps) {
    const input = useRef<HTMLInputElement>(null);
    const { pending, run } = useProfileAction();
    const image = getProfileImage(contact);

    function upload(file: File) {
        return run(async () => {
            const body = new FormData();
            body.append("file", await smartCropImageToSquare(file));
            body.append("contactId", String(contact.id));
            const { url } = await requestJson<{ url: string }>("/api/rolodex/contacts/image", "POST", body);
            update(() => ({ custom_profile_image_url: url }));
        });
    }

    return (
        <>
            <input
                ref={input} type="file" hidden accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void upload(file);
                }}
            />
            <button
                className="group relative mb-3 flex h-32 w-32 items-center justify-center rounded-full bg-gray-50 ring-1 ring-gray-100 dark:bg-gray-800 dark:ring-gray-700"
                onClick={() => input.current?.click()} aria-label="Change profile photo" disabled={pending}
            >
                {image ? (
                    <Image
                        src={image.replace(/_(normal|bigger)\./, "_400x400.")}
                        alt={contact.name} width={128} height={128} unoptimized className="h-full w-full rounded-full object-cover"
                    />
                ) : (
                    <span className="text-4xl font-medium text-gray-300 dark:text-gray-600">{contact.name.charAt(0).toUpperCase()}</span>
                )}
                <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/30 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:opacity-100">
                    {pending ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
                </span>
            </button>
        </>
    );
}

function Name(props: ProfileProps) {
    const [draft, setDraft] = useState<string | null>(null);
    const { pending, run } = useProfileAction();
    const cancel = () => setDraft(null);

    if (draft === null) {
        return (
            <button
                onClick={() => setDraft(props.contact.name)}
                className="group inline-flex max-w-full items-center gap-2 break-words text-2xl font-semibold tracking-tight text-gray-900 transition-colors hover:text-gray-600 dark:text-white dark:hover:text-gray-300"
            >
                {props.contact.name}
                <Pencil className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-50" />
            </button>
        );
    }

    return (
        <form
            className="flex items-center justify-center gap-2"
            onKeyDown={(event) => cancelOnEscape(event, cancel)}
            onSubmit={(event) => {
                event.preventDefault();
                if (!draft.trim()) return;
                void run(async () => {
                    await saveField(props, "name", draft.trim());
                    cancel();
                });
            }}
        >
            <input
                aria-label="Contact name" autoFocus value={draft} disabled={pending} onChange={(event) => setDraft(event.target.value)}
                className="min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-center text-lg text-gray-900 focus:outline-none focus:ring-1 focus:ring-gray-300 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
            <EditorActions pending={pending} disabled={!draft.trim()} cancel={cancel} />
        </form>
    );
}

const control = "absolute top-5 z-10 rounded-lg p-2 text-gray-300 transition-all hover:bg-gray-50 hover:text-gray-500 dark:hover:bg-gray-800/50";

export default function ProfileHeader({ onClose, ...props }: ProfileProps & { onClose: () => void }) {
    const { contact } = props;
    const { pending, run } = useProfileAction();
    const Visibility = contact.hidden ? Eye : EyeOff;
    const username = contact.x_profile?.username;

    return (
        <SheetHeader>
            <SheetTitle className="sr-only">{contact.name}</SheetTitle>
            <SheetDescription className="sr-only">Contact profile for {contact.name}</SheetDescription>
            <button onClick={onClose} className={`${control} left-5`} aria-label="Close panel">
                <PanelRightClose className="h-4 w-4" />
            </button>
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger className={`${control} right-5`} aria-label="More options">
                    <MoreHorizontal className="h-4 w-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent {...overlayEvents} align="end" className="min-w-[160px] rounded-lg">
                    <DropdownMenuItem disabled={pending} onSelect={() => run(async () => {
                        await saveField(props, "hidden", !contact.hidden);
                    })}>
                        <Visibility /> {contact.hidden ? "Show contact" : "Hide contact"}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <div className="flex flex-col items-center px-6 pb-3 pt-10">
                <Avatar {...props} />
                <div className="w-full text-center">
                    <Name {...props} />
                    {username && (
                        <div>
                            <a href={`https://x.com/${username}`} target="_blank" rel="noopener noreferrer"
                                className="mt-0.5 inline-block text-sm text-gray-400 transition-colors hover:text-gray-600 dark:hover:text-gray-300">
                                @{username}
                            </a>
                        </div>
                    )}
                    {contact.last_touchpoint && (
                        <p className="mt-1.5 text-xs text-gray-300 dark:text-gray-600">
                            Last connected {formatTimeAgo(contact.last_touchpoint)}
                        </p>
                    )}
                </div>
            </div>
        </SheetHeader>
    );
}
