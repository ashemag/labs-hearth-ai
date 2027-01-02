import { useState } from "react";
import { AtSign, ExternalLink, Linkedin, Plus, X } from "lucide-react";
import { errorMessage, RequestError, requestJson } from "@/lib/request";
import { isXProfileInput } from "@/lib/x/username";
import { lookupError } from "../hooks/useContactCreation";
import type { LinkedInProfile, Website, XProfile } from "../types";
import { EditorActions, cancelOnEscape } from "./EditorActions";
import { appendOnce, websiteHref, type ProfileProps } from "./model";
import { useProfileAction } from "./useProfileAction";

const social = "inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700";
const site = "bg-green-50 py-1.5 text-xs text-green-700 dark:bg-green-900/30 dark:text-green-300";

async function linkProfile({ contact, update }: ProfileProps, link: string) {
    const people_id = contact.id;
    if (isXProfileInput(link)) {
        const data = await requestJson<{ x_profile: XProfile; custom_profile_image_url: string | null }>(
            "/api/rolodex/link-x", "POST", { people_id, handle: link }
        );
        update((current) => ({
            x_profile: data.x_profile,
            custom_profile_image_url: current.custom_profile_image_url || data.custom_profile_image_url,
        }));
    } else if (/^(?:https?:\/\/)?(?:[\w-]+\.)?linkedin\.com\//i.test(link)) {
        const data = await requestJson<{ linkedin_profile: LinkedInProfile }>(
            "/api/rolodex/link-linkedin", "POST", { people_id, linkedin_url: link }
        );
        update(() => ({ linkedin_profile: data.linkedin_profile }));
    } else {
        if (!websiteHref(link)) throw new Error("Enter a website URL or social profile.");
        const { website } = await requestJson<{ website: Website }>(
            "/api/rolodex/websites", "POST", { people_id, url: link }
        );
        update((current) => ({ websites: appendOnce(current.websites, website) }));
    }
}

export default function ProfileLinks(props: ProfileProps) {
    const { contact, update } = props;
    const [draft, setDraft] = useState<string | null>(null);
    const [error, setError] = useState<React.ReactNode>(null);
    const { pending, run } = useProfileAction();
    const username = contact.x_profile?.username;
    const linkedin = websiteHref(contact.linkedin_profile?.linkedin_url || "");

    function cancel() {
        setDraft(null);
        setError(null);
    }

    function add(event: React.FormEvent) {
        event.preventDefault();
        if (!draft?.trim()) return;
        setError(null);
        void run(async () => {
            await linkProfile(props, draft.trim());
            cancel();
        }, (failure) => setError(lookupError(failure instanceof RequestError ? failure.status : 0, errorMessage(failure))));
    }

    function remove(id: number) {
        void run(async () => {
            await requestJson(`/api/rolodex/websites?id=${id}`, "DELETE");
            update((current) => ({ websites: current.websites.filter((website) => website.id !== id) }));
        });
    }

    return (
        <section>
            <h3 className="mb-3 text-[13px] font-medium text-gray-500 dark:text-gray-400">Links</h3>
            <div className="flex flex-wrap gap-2">
                {username && (
                    <a href={`https://x.com/${username}`} target="_blank" rel="noopener noreferrer" className={social}>
                        <AtSign className="h-3 w-3" />{username}
                    </a>
                )}
                {linkedin && (
                    <a href={linkedin} target="_blank" rel="noopener noreferrer" className={social}>
                        <Linkedin className="h-3 w-3" />LinkedIn
                    </a>
                )}
                {contact.websites.map((website) => (
                    <div key={website.id} className="group/website inline-flex items-center gap-0.5">
                        <a
                            href={websiteHref(website.url) ?? undefined} target="_blank" rel="noopener noreferrer"
                            className={`${site} inline-flex items-center gap-1.5 rounded-l-full px-3 font-medium hover:bg-green-100`}
                        >
                            <ExternalLink className="h-3 w-3" />{website.url.replace(/^https?:\/\//, "").slice(0, 20)}
                        </a>
                        <button
                            onClick={() => remove(website.id)} disabled={pending} aria-label={`Remove website ${website.url}`}
                            className={`${site} rounded-r-full px-1.5 hover:bg-red-100 hover:text-red-500 focus-visible:opacity-100 group-hover/website:opacity-100 [@media(hover:hover)]:opacity-0`}
                        >
                            <X className="h-3 w-3" />
                        </button>
                    </div>
                ))}
                {draft !== null ? (
                    <form className="flex max-w-full items-center gap-2" onSubmit={add} onKeyDown={(event) => cancelOnEscape(event, cancel)}>
                        <input
                            aria-label="Link" placeholder="x.com/handle or URL" autoFocus value={draft} disabled={pending}
                            onChange={(event) => { setDraft(event.target.value); setError(null); }}
                            className="min-w-0 rounded border border-gray-200 bg-white px-2 py-1 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                        />
                        <EditorActions pending={pending} disabled={!draft.trim()} cancel={cancel} />
                    </form>
                ) : (
                    <button
                        onClick={() => setDraft("")} disabled={pending}
                        className="inline-flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-500 hover:border-gray-400 hover:text-gray-700 dark:border-gray-700 dark:hover:text-gray-300"
                    >
                        <Plus className="h-3 w-3" /> Add link
                    </button>
                )}
            </div>
            {error && <p role="alert" className="mt-1 text-xs text-red-500">{error}</p>}
        </section>
    );
}
