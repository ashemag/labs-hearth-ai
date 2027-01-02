import { useState } from "react";
import { AlertTriangle, Hash, Plus, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "@/lib/request";
import type { SlackWorkspace } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import { SettingsCard, SettingsEmpty, SettingsError, SettingsLoading, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

function describe(workspace: SlackWorkspace) {
    if (workspace.connection_status === "needs_reauthorization") {
        const { missing_scopes: missing } = workspace;
        if (!missing.length) return "Reconnect to verify your Slack account.";
        return `Missing ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}`;
    }
    return `Connected ${new Date(workspace.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
}

export default function SlackSettings() {
    const { data, setData, error, reload, loading } = useResource<{ workspaces: SlackWorkspace[] }>("/api/slack/workspaces");
    const [connecting, setConnecting] = useState(false);
    const [disconnecting, setDisconnecting] = useState<string | null>(null);
    const busy = connecting || disconnecting !== null;
    const workspaces = data?.workspaces ?? [];

    const connect = () => {
        setConnecting(true);
        window.location.href = "/api/slack/connect";
    };

    const disconnect = async ({ team_id, team_name }: SlackWorkspace) => {
        setDisconnecting(team_id);
        try {
            await requestJson(`/api/slack/workspaces?team_id=${encodeURIComponent(team_id)}`, "DELETE");
            setData(current => current && { workspaces: current.workspaces.filter(saved => saved.team_id !== team_id) });
            toast.success(`Disconnected ${team_name || team_id}`);
        } catch (error) {
            toast.error("Could not disconnect Slack", { description: errorMessage(error) });
        } finally {
            setDisconnecting(null);
        }
    };

    return (
        <SettingsSection title="Slack" description="Message Hearth in Slack, or mention it in a channel, to save notes to your contacts.">
            {loading && <SettingsLoading label="Loading Slack workspaces" />}
            {error && <SettingsError title="Could not load Slack workspaces" message={error} onRetry={reload} />}
            {workspaces.some(workspace => workspace.connection_status === "needs_reauthorization") && (
                <Alert variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    <AlertTitle>Slack needs your permission again</AlertTitle>
                    <AlertDescription>
                        Reauthorize the workspace below so Hearth can verify your Slack account and process your messages and mentions.
                    </AlertDescription>
                </Alert>
            )}
            {data && (
                <SettingsCard
                    title="Workspaces"
                    description="Try a message like “Nicole is moving to New York”."
                    action={
                        <Button variant={workspaces.length > 0 ? "outline" : "default"} disabled={busy} onClick={connect}>
                            {connecting ? <Spinner /> : <Plus aria-hidden="true" className="h-4 w-4" />}
                            {workspaces.length > 0 ? "Connect another" : "Connect Slack"}
                        </Button>
                    }
                >
                    {workspaces.length === 0 ? (
                        <SettingsEmpty icon={<Hash aria-hidden="true" className="h-5 w-5" />} title="No workspaces connected" />
                    ) : (
                        <ul className="divide-y">
                            {workspaces.map(workspace => {
                                const name = workspace.team_name || workspace.team_id;
                                const needsPermission = workspace.connection_status === "needs_reauthorization";
                                return (
                                    <li key={workspace.team_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-[10rem] flex-1">
                                            <p className="truncate text-sm font-medium">{name}</p>
                                            <p className="text-xs text-muted-foreground">{describe(workspace)}</p>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {needsPermission ? (
                                                <Button disabled={busy} onClick={connect}>
                                                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                                                    Reauthorize
                                                </Button>
                                            ) : (
                                                <Badge variant="secondary">Connected</Badge>
                                            )}
                                            <ConfirmDialog
                                                title={`Disconnect ${name}?`}
                                                description="Hearth will stop reading messages and mentions from this workspace. Notes you already saved stay."
                                                action="Disconnect"
                                                onConfirm={() => void disconnect(workspace)}
                                            >
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="text-muted-foreground"
                                                    aria-label={`Disconnect ${name}`}
                                                    disabled={busy}
                                                >
                                                    {disconnecting === workspace.team_id ? <Spinner /> : <Unplug aria-hidden="true" className="h-4 w-4" />}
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
        </SettingsSection>
    );
}
