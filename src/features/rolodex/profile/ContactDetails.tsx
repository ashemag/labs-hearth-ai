import { useState } from "react";
import { Mail, Phone, Plus, X } from "lucide-react";
import { requestJson } from "@/lib/request";
import type { ContactInfo } from "../types";
import { EditorActions, cancelOnEscape } from "./EditorActions";
import { appendOnce, formatPhone, type ProfileProps } from "./model";
import { useProfileAction } from "./useProfileAction";

const fields = "min-w-0 rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-white";
const endpoint = "/api/rolodex/contact-info";

export default function ContactDetails({ contact, update }: ProfileProps) {
    const [type, setType] = useState<ContactInfo["type"]>("phone");
    const [value, setValue] = useState<string | null>(null);
    const { pending, run } = useProfileAction();

    function cancel() {
        setValue(null);
        setType("phone");
    }

    function add(event: React.FormEvent) {
        event.preventDefault();
        if (!value?.trim()) return;
        void run(async () => {
            const { contact_info } = await requestJson<{ contact_info: ContactInfo }>(endpoint, "POST", {
                people_id: contact.id, type, value: value.trim(),
            });
            // Calendar matching runs in the background. Realtime supplies the matched events.
            update((current) => ({ contact_info: appendOnce(current.contact_info, contact_info) }));
            cancel();
        });
    }

    function remove(id: number) {
        void run(async () => {
            await requestJson(`${endpoint}?id=${id}`, "DELETE");
            update((current) => ({ contact_info: current.contact_info.filter((info) => info.id !== id) }));
        });
    }

    return (
        <div className="px-6 py-4">
            <h3 className="mb-3 text-[13px] font-medium text-gray-500 dark:text-gray-400">Phone &amp; Email</h3>
            <div className="space-y-1.5">
                {contact.contact_info.map((info) => {
                    const Icon = info.type === "phone" ? Phone : Mail;
                    return (
                        <div key={info.id} className="group/info flex items-center gap-2">
                            <Icon className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                            <span className="min-w-0 break-words text-sm text-gray-700 dark:text-gray-300">
                                {info.type === "phone" ? formatPhone(info.value) : info.value}
                            </span>
                            <button
                                onClick={() => remove(info.id)} disabled={pending} aria-label={`Remove ${info.value}`}
                                className="p-0.5 text-gray-300 transition-colors hover:text-red-500 focus-visible:opacity-100 group-hover/info:opacity-100 [@media(hover:hover)]:opacity-0"
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </div>
                    );
                })}
                {value !== null ? (
                    <form className="flex items-center gap-2" onSubmit={add} onKeyDown={(event) => cancelOnEscape(event, cancel)}>
                        <select
                            aria-label="Contact method" className={fields} value={type} disabled={pending}
                            onChange={(event) => setType(event.target.value === "email" ? "email" : "phone")}
                        >
                            <option value="phone">Phone</option>
                            <option value="email">Email</option>
                        </select>
                        <input
                            aria-label={type === "phone" ? "Phone number" : "Email address"}
                            type={type === "email" ? "email" : "tel"} value={value} autoFocus disabled={pending}
                            placeholder={type === "phone" ? "555-123-4567" : "email@example.com"}
                            onChange={(event) => setValue(event.target.value)} className={`${fields} flex-1`}
                        />
                        <EditorActions pending={pending} disabled={!value.trim()} cancel={cancel} />
                    </form>
                ) : (
                    <button
                        onClick={() => setValue("")} disabled={pending}
                        className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-400"
                    >
                        <Plus className="h-3 w-3" /> Add phone or email
                    </button>
                )}
            </div>
        </div>
    );
}
