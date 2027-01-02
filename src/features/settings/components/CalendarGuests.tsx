import { useState } from "react";
import { AlertTriangle, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { reviewableSuggestions, unmatchedGuests } from "../calendar";
import { addEmails, normalizeEmail } from "../emails";
import type { Profile } from "../hooks/useProfile";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "@/lib/request";
import type { MatchSuggestion, UnmatchedAttendee } from "../types";
import ContactCombobox, { useContacts } from "./ContactCombobox";
import { SettingsCard, SettingsError, SettingsLoading } from "./SettingsSection";
import Spinner from "./Spinner";

const endpoint = "/api/google-calendar/unmatched";

function describeSuggestion(suggestion: MatchSuggestion) {
    switch (suggestion.action) {
        case "match": return `Link to ${suggestion.matched_contact_name ?? "an existing contact"}`;
        case "create": return `Create ${suggestion.suggested_name ?? "a new contact"}`;
        case "me": return "Add to your email addresses";
        case "skip": return "Skip, this looks like a shared address";
    }
}

/** People from connected calendars who are not linked to a contact yet. */
export default function CalendarGuests({ profile, ownEmails }: { profile: Profile; ownEmails: string[] }) {
    const { data, setData, error, reload, loading } = useResource<{ unmatched: UnmatchedAttendee[] }>(endpoint);
    const contacts = useContacts();
    const [suggestions, setSuggestions] = useState<MatchSuggestion[]>([]);
    const [suggestError, setSuggestError] = useState<string | null>(null);
    const [suggesting, setSuggesting] = useState(false);
    const [pending, setPending] = useState<string | null>(null);
    const [acceptingAll, setAcceptingAll] = useState(false);
    const guests = unmatchedGuests(data?.unmatched ?? [], ownEmails);
    const busy = !!pending || acceptingAll || suggesting;

    const dismissSuggestion = (email: string) => {
        setSuggestions(current => current.filter(suggestion => suggestion.attendee_email !== email));
    };

    /** Run one change for a guest, then take them off both lists. */
    const resolve = async (email: string, success: string, change: () => Promise<unknown>) => {
        setPending(email);
        try {
            await change();
            const isOther = (item: UnmatchedAttendee) => normalizeEmail(item.attendee_email) !== normalizeEmail(email);
            setData(current => current && { unmatched: current.unmatched.filter(isOther) });
            setSuggestions(current => current.filter(isOther));
            toast.success(success);
        } catch (error) {
            toast.error(`Could not update ${email}`, { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    const link = (email: string, contact: { id: number; name: string }) => resolve(email, `Linked to ${contact.name}`,
        () => requestJson(endpoint, "PATCH", { attendee_email: email, people_id: contact.id }));
    const create = (email: string, name: string) => resolve(email, `Linked to ${name}`,
        () => requestJson(endpoint, "POST", { attendee_email: email, name }));
    const markAsMe = (email: string) => resolve(email, "Added to your email addresses",
        () => profile.updateLinkedEmails(emails => addEmails(emails, [email])));

    const accept = async (suggestion: MatchSuggestion) => {
        const { action, attendee_email: email, matched_contact_id: id, matched_contact_name: name, suggested_name: newName } = suggestion;
        if (action === "me") await markAsMe(email);
        else if (action === "match" && id) await link(email, { id, name: name ?? "contact" });
        else if (action === "create" && newName) await create(email, newName);
        else dismissSuggestion(email);
    };

    const acceptAll = async () => {
        setAcceptingAll(true);
        // One at a time. Anything that fails stays in the list.
        for (const suggestion of suggestions) await accept(suggestion);
        setAcceptingAll(false);
    };

    const suggest = async () => {
        setSuggesting(true);
        setSuggestError(null);
        try {
            const result = await requestJson<{ suggestions?: MatchSuggestion[]; error?: string }>(`${endpoint}/suggest`, "POST");
            if (result.error) throw new Error(result.error);
            const reviewable = reviewableSuggestions(guests, result.suggestions ?? []);
            setSuggestions(reviewable);
            if (!reviewable.length) toast.info("No suggestions this time");
        } catch (error) {
            setSuggestError(errorMessage(error));
        } finally {
            setSuggesting(false);
        }
    };

    if (error) return <SettingsError title="Could not load calendar guests" message={error} onRetry={reload} />;
    if (loading) return <SettingsLoading label="Loading calendar guests" />;
    if (guests.length === 0) return null;

    const reviewing = suggestions.length > 0;

    return (
        <SettingsCard
            title={reviewing ? "Suggested matches" : "Guests without a contact"}
            description={reviewing
                ? "Check each one before you accept it."
                : `${guests.length} ${guests.length === 1 ? "person" : "people"} from your calendar.`}
            action={reviewing ? (
                <div className="flex gap-2">
                    <Button variant="ghost" disabled={busy} onClick={() => setSuggestions([])}>Cancel</Button>
                    <Button disabled={busy} onClick={() => void acceptAll()}>
                        {acceptingAll && <Spinner />}
                        Accept all
                    </Button>
                </div>
            ) : (
                <Button disabled={busy} onClick={() => void suggest()}>
                    {suggesting ? <Spinner /> : <Sparkles aria-hidden="true" className="h-4 w-4" />}
                    {suggesting ? "Finding matches…" : "Suggest matches"}
                </Button>
            )}
        >
            {suggestError && (
                <Alert variant="destructive" className="mb-4">
                    <AlertTriangle aria-hidden="true" />
                    <AlertTitle>Could not suggest matches</AlertTitle>
                    <AlertDescription>{suggestError}</AlertDescription>
                </Alert>
            )}
            <ul className="divide-y">
                {reviewing ? suggestions.map(suggestion => {
                    const email = suggestion.attendee_email;
                    return (
                        <li key={email} className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                            <Guest guest={suggestion}>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                    <span className="text-sm">{describeSuggestion(suggestion)}</span>
                                    {suggestion.action !== "skip" && (
                                        <Badge variant={suggestion.confidence === "high" ? "secondary" : "outline"}>
                                            {suggestion.confidence} confidence
                                        </Badge>
                                    )}
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">{suggestion.reason}</p>
                            </Guest>
                            <div className="flex items-center gap-1">
                                {suggestion.action !== "me" && (
                                    <Button variant="ghost" disabled={busy} onClick={() => void markAsMe(email)}>This is me</Button>
                                )}
                                {suggestion.action !== "skip" && (
                                    <Button variant="outline" disabled={busy} onClick={() => void accept(suggestion)}>
                                        {pending === email && <Spinner />}
                                        Accept
                                    </Button>
                                )}
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="text-muted-foreground"
                                    aria-label={`Dismiss the suggestion for ${email}`}
                                    disabled={busy}
                                    onClick={() => dismissSuggestion(email)}
                                >
                                    <X aria-hidden="true" className="h-4 w-4" />
                                </Button>
                            </div>
                        </li>
                    );
                }) : guests.map(guest => {
                    const email = guest.attendee_email;
                    return (
                        <li key={email} className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                            <Guest guest={guest} />
                            <div className="flex items-center gap-1">
                                <Button variant="ghost" disabled={busy} onClick={() => void markAsMe(email)}>This is me</Button>
                                <ContactCombobox
                                    label={guest.attendee_name || email}
                                    defaultName={guest.attendee_name}
                                    contacts={contacts}
                                    pending={pending === email}
                                    disabled={busy}
                                    onSelect={contact => void link(email, contact)}
                                    onCreate={name => void create(email, name)}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>
        </SettingsCard>
    );
}

function Guest({ guest, children }: { guest: UnmatchedAttendee; children?: React.ReactNode }) {
    return (
        <div className="min-w-[12rem] flex-1">
            <p className="truncate text-sm font-medium">{guest.attendee_name || guest.attendee_email}</p>
            <p className="truncate text-xs text-muted-foreground">
                {guest.attendee_name && `${guest.attendee_email} · `}
                {guest.event_count} {guest.event_count === 1 ? "event" : "events"}
            </p>
            {children}
        </div>
    );
}
