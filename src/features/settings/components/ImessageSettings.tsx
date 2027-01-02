import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Mail, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "@/lib/request";
import type { PreviewMessage, UnmatchedHandle } from "../types";
import ContactCombobox, { useContacts } from "./ContactCombobox";
import { SettingsCard, SettingsEmpty, SettingsError, SettingsLoading, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

const endpoint = "/api/rolodex/imessage-unmatched";

interface UnmatchedResponse {
    unmatched: UnmatchedHandle[];
    handleImages?: Record<string, string>;
}

function formatHandle(handle: string) {
    if (handle.includes("@")) return handle;
    return handle.replace(/[^+\d]/g, "")
        .replace(/^\+?1?(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3")
        .replace(/^\+(\d{1,3})(\d{3})(\d{3})(\d{4})$/, "+$1 ($2) $3-$4");
}

export default function ImessageSettings() {
    const { data, setData, error, reload, loading } = useResource<UnmatchedResponse>(endpoint);
    const contacts = useContacts();
    const [pending, setPending] = useState<string | null>(null);
    const [expanded, setExpanded] = useState<string | null>(null);
    const unmatched = data?.unmatched ?? [];

    const hide = (handleId: string) => {
        setData(current => current && { ...current, unmatched: current.unmatched.filter(item => item.handle_id !== handleId) });
    };

    const link = async (handleId: string, name: string, method: "PATCH" | "POST", body: object) => {
        setPending(handleId);
        try {
            await requestJson(endpoint, method, { handle_id: handleId, ...body });
            hide(handleId);
            toast.success(`Linked to ${name}`);
        } catch (error) {
            toast.error(`Could not link to ${name}`, { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    return (
        <SettingsSection title="iMessage" description="Link people you message to contacts in your Rolodex.">
            {loading && <SettingsLoading label="Loading iMessage conversations" />}
            {error && <SettingsError title="Could not load iMessage conversations" message={error} onRetry={reload} />}
            {data && unmatched.length === 0 && (
                <SettingsEmpty
                    icon={<Check aria-hidden="true" className="h-5 w-5" />}
                    title="Everyone is matched"
                    description="New people show up here after your messages sync."
                />
            )}
            {unmatched.length > 0 && (
                <SettingsCard
                    title="Not matched yet"
                    description={`${unmatched.length} ${unmatched.length === 1 ? "person" : "people"}. Select someone to read recent messages.`}
                >
                    <ul className="divide-y">
                        {unmatched.map(item => {
                            const handle = formatHandle(item.handle_id);
                            const name = item.contact_name || handle;
                            const image = data?.handleImages?.[item.handle_id];
                            const isOpen = expanded === item.handle_id;
                            const HandleIcon = item.handle_id.includes("@") ? Mail : Phone;
                            return (
                                <li key={item.handle_id} className="py-3 first:pt-0 last:pb-0">
                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                        <button
                                            type="button"
                                            aria-expanded={isOpen}
                                            onClick={() => setExpanded(isOpen ? null : item.handle_id)}
                                            className="flex min-w-[12rem] flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                        >
                                            <ChevronRight
                                                aria-hidden="true"
                                                className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")}
                                            />
                                            <Avatar className="h-9 w-9">
                                                {image && <AvatarImage src={image} alt="" className="object-cover" />}
                                                <AvatarFallback>
                                                    <HandleIcon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                                                </AvatarFallback>
                                            </Avatar>
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-medium">{name}</span>
                                                <span className="block truncate text-xs text-muted-foreground">
                                                    {item.contact_name && `${handle} · `}
                                                    {item.message_count} {item.message_count === 1 ? "message" : "messages"}
                                                </span>
                                            </span>
                                        </button>
                                        <div className="flex items-center gap-1">
                                            <ContactCombobox
                                                label={name}
                                                defaultName={item.contact_name}
                                                contacts={contacts}
                                                pending={pending === item.handle_id}
                                                disabled={!!pending}
                                                onSelect={contact => void link(item.handle_id, contact.name, "PATCH", { people_id: contact.id })}
                                                onCreate={newName => void link(item.handle_id, newName, "POST", { name: newName })}
                                            />
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="text-muted-foreground"
                                                aria-label={`Hide ${name} for now`}
                                                title="Hide for now"
                                                disabled={pending === item.handle_id}
                                                onClick={() => hide(item.handle_id)}
                                            >
                                                <X aria-hidden="true" className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                    {isOpen && <MessagePreview handleId={item.handle_id} />}
                                </li>
                            );
                        })}
                    </ul>
                </SettingsCard>
            )}
        </SettingsSection>
    );
}

function MessagePreview({ handleId }: { handleId: string }) {
    const { data, error } = useResource<{ messages: PreviewMessage[] }>(
        `/api/rolodex/imessage-preview?handle_id=${encodeURIComponent(handleId)}`
    );
    const scroller = useRef<HTMLDivElement>(null);
    const messages = data?.messages ?? [];

    useEffect(() => {
        if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    }, [data]);

    return (
        <div ref={scroller} tabIndex={0} role="region" aria-label="Recent messages" className="mt-3 max-h-64 space-y-1.5 overflow-y-auto rounded-lg bg-muted/50 p-3">
            {messages.map((message, index) => (
                <div key={index} className={cn("flex", message.is_from_me && "justify-end")}>
                    <p
                        className={cn(
                            "max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm",
                            message.is_from_me ? "bg-primary text-primary-foreground" : "border bg-background"
                        )}
                    >
                        <span className="sr-only">{message.is_from_me ? "You: " : "Them: "}</span>
                        {message.message_text}
                    </p>
                </div>
            ))}
            {messages.length === 0 && (
                <p role="status" className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
                    {error ?? (data ? "No messages found." : <><Spinner /> Loading messages…</>)}
                </p>
            )}
        </div>
    );
}
