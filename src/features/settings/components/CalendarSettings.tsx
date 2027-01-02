import { useEffect, useState } from "react";
import { AlertTriangle, Calendar, Plus, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addEmails } from "../emails";
import type { Profile } from "../hooks/useProfile";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "@/lib/request";
import type { CalendarWatch, GoogleAccount } from "../types";
import CalendarGuests from "./CalendarGuests";
import ConfirmDialog from "./ConfirmDialog";
import { SettingsCard, SettingsEmpty, SettingsError, SettingsLoading, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

interface CalendarSettingsProps {
    profile: Profile;
    /** Google just redirected back here and the first sync is still running. */
    syncing: boolean;
    connectError: string | null;
}

function describe(account: GoogleAccount) {
    if (account.connection_status === "needs_reconnect") return account.status_message || "Reconnect to sync new events";
    if (!account.last_sync_at) return "Waiting for the first sync";
    const synced = new Date(account.last_sync_at);
    return `Synced ${synced.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
}

export default function CalendarSettings({ profile, syncing, connectError }: CalendarSettingsProps) {
    const { data, setData, error, reload, loading } = useResource<{ accounts: GoogleAccount[] }>("/api/google-calendar/accounts");
    const { data: watchData } = useResource<{ watches: CalendarWatch[] }>("/api/google-calendar/watch");
    const [connecting, setConnecting] = useState<number | "new" | null>(null);
    const [disconnecting, setDisconnecting] = useState<number | null>(null);
    const busy = connecting !== null || disconnecting !== null;
    const { linkedEmails, updateLinkedEmails } = profile;
    const accounts = data?.accounts ?? [];
    const profileLoaded = !!linkedEmails;

    // A connected calendar belongs to the user, so its address should never be offered as a contact.
    useEffect(() => {
        if (!profileLoaded || !data?.accounts?.length) return;
        updateLinkedEmails(emails => addEmails(emails, data.accounts.map(account => account.google_email))).catch(error => {
            toast.error("Could not link your calendar addresses", { description: errorMessage(error) });
        });
    }, [data, profileLoaded, updateLinkedEmails]);

    const connect = async (account?: GoogleAccount) => {
        setConnecting(account?.id ?? "new");
        try {
            const query = account ? `?email=${encodeURIComponent(account.google_email)}` : "";
            const { authUrl } = await requestJson<{ authUrl?: string }>(`/api/google-calendar/auth${query}`);
            if (!authUrl) throw new Error("Google sign-in is not available right now.");
            window.location.href = authUrl;
        } catch (error) {
            toast.error("Could not connect Google Calendar", { description: errorMessage(error) });
            setConnecting(null);
        }
    };

    const disconnect = async (account: GoogleAccount) => {
        setDisconnecting(account.id);
        try {
            await requestJson(`/api/google-calendar/accounts?id=${account.id}`, "DELETE");
            setData(current => current && { accounts: current.accounts.filter(saved => saved.id !== account.id) });
            toast.success(`Disconnected ${account.google_email}`);
        } catch (error) {
            toast.error("Could not disconnect Google Calendar", { description: errorMessage(error) });
        } finally {
            setDisconnecting(null);
        }
    };

    const isLive = (account: GoogleAccount) => !!watchData?.watches?.some(
        watch => watch.google_oauth_id === account.id && new Date(watch.expiration) > new Date()
    );

    return (
        <SettingsSection title="Calendar" description="Connect Google Calendar to track meetings with your contacts.">
            {connectError ? (
                <Alert variant="destructive">
                    <AlertTriangle aria-hidden="true" />
                    <AlertTitle>Google Calendar was not connected</AlertTitle>
                    <AlertDescription>
                        {connectError === "oauth_denied" ? "Google did not get your permission." : "Something went wrong along the way."}{" "}
                        Please try connecting again.
                    </AlertDescription>
                </Alert>
            ) : syncing && (
                <Alert role="status">
                    <RefreshCw aria-hidden="true" />
                    <AlertTitle>Calendar connected</AlertTitle>
                    <AlertDescription>Your events are syncing in the background and will appear when that finishes.</AlertDescription>
                </Alert>
            )}
            {loading && <SettingsLoading label="Loading calendar accounts" />}
            {error && <SettingsError title="Could not load calendar accounts" message={error} onRetry={reload} />}
            {accounts.some(account => account.connection_status === "needs_reconnect") && (
                <Alert variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    <AlertTitle>A calendar needs to be reconnected</AlertTitle>
                    <AlertDescription>Google no longer accepts the saved sign-in, so new events will not appear until you reconnect.</AlertDescription>
                </Alert>
            )}
            {data && (
                <SettingsCard
                    title="Google accounts"
                    action={
                        <Button variant={accounts.length > 0 ? "outline" : "default"} disabled={busy} onClick={() => void connect()}>
                            {connecting === "new" ? <Spinner /> : <Plus aria-hidden="true" className="h-4 w-4" />}
                            {accounts.length > 0 ? "Add account" : "Connect Google"}
                        </Button>
                    }
                >
                    {accounts.length === 0 ? (
                        <SettingsEmpty icon={<Calendar aria-hidden="true" className="h-5 w-5" />} title="No accounts connected" />
                    ) : (
                        <ul className="divide-y">
                            {accounts.map(account => {
                                const needsReconnect = account.connection_status === "needs_reconnect";
                                return (
                                    <li key={account.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-[12rem] flex-1">
                                            <p className="truncate text-sm font-medium">{account.google_email}</p>
                                            <p className="text-xs text-muted-foreground">{describe(account)}</p>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {!needsReconnect && isLive(account) && (
                                                <Badge variant="secondary" className="mr-1">Live</Badge>
                                            )}
                                            <Button
                                                variant={needsReconnect ? "default" : "ghost"}
                                                disabled={busy}
                                                onClick={() => void connect(account)}
                                            >
                                                {connecting === account.id && <Spinner />}
                                                Reconnect
                                            </Button>
                                            <ConfirmDialog
                                                title={`Disconnect ${account.google_email}?`}
                                                description="Hearth will stop syncing this calendar and delete the meetings it saved from it. Connect it again to bring them back."
                                                action="Disconnect"
                                                onConfirm={() => void disconnect(account)}
                                            >
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="text-muted-foreground"
                                                    aria-label={`Disconnect ${account.google_email}`}
                                                    disabled={busy}
                                                >
                                                    {disconnecting === account.id ? <Spinner /> : <Unplug aria-hidden="true" className="h-4 w-4" />}
                                                </Button>
                                            </ConfirmDialog>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </SettingsCard>
            )}
            {/* Disconnecting an account removes its guests, so load the list again. */}
            {accounts.length > 0 && profile.loadError && (
                <SettingsError title="Could not load your email addresses" message={profile.loadError} onRetry={profile.retry} />
            )}
            {accounts.length > 0 && linkedEmails && (
                <CalendarGuests
                    key={accounts.length}
                    profile={profile}
                    ownEmails={addEmails(linkedEmails, [profile.user?.email ?? "", ...accounts.map(account => account.google_email)])}
                />
            )}
        </SettingsSection>
    );
}
