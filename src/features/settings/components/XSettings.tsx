import { useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "@/lib/request";
import ConfirmDialog from "./ConfirmDialog";
import { SettingsCard, SettingsError, SettingsLoading, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

const endpoint = "/api/user/x-settings";

export default function XSettings() {
    const { data, setData, error, reload, loading } = useResource<{ hasToken: boolean }>(endpoint);
    // Keep the token out of React state. It only lives in the input until it is saved.
    const input = useRef<HTMLInputElement>(null);
    const [hasInput, setHasInput] = useState(false);
    const [replacing, setReplacing] = useState(false);
    const [pending, setPending] = useState<"save" | "remove" | null>(null);

    const closeForm = () => {
        setHasInput(false);
        setReplacing(false);
    };

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        const bearerToken = input.current?.value.trim();
        if (!bearerToken || pending) return;
        setPending("save");
        try {
            setData(await requestJson(endpoint, "POST", { bearerToken }));
            if (input.current) input.current.value = "";
            closeForm();
            toast.success("X token saved");
        } catch (error) {
            toast.error("Could not save your X token", { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    const remove = async () => {
        setPending("remove");
        try {
            setData(await requestJson(endpoint, "DELETE"));
            toast.success("X token removed");
        } catch (error) {
            toast.error("Could not remove your X token", { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    return (
        <SettingsSection
            title="X API"
            description="Hearth uses your own X developer access to look up profiles and search Discover."
        >
            {loading && <SettingsLoading label="Loading X settings" />}
            {error && <SettingsError title="Could not load X settings" message={error} onRetry={reload} />}
            {data?.hasToken && !replacing && (
                <SettingsCard title="Bearer Token">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <div className="flex min-w-[12rem] flex-1 items-center gap-3">
                            <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-green-600" />
                            <div>
                                <p className="text-sm font-medium">Token saved</p>
                                <p className="text-xs text-muted-foreground">Hearth encrypts your token on the server.</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1">
                            <Button type="button" variant="outline" disabled={!!pending} onClick={() => setReplacing(true)}>
                                Replace
                            </Button>
                            <ConfirmDialog
                                title="Remove your X token?"
                                description="X lookups will stop until you add a token again. Your saved contacts stay as they are."
                                action="Remove token"
                                onConfirm={remove}
                            >
                                <Button type="button" variant="ghost" disabled={!!pending}>
                                    {pending === "remove" && <Spinner />}
                                    Remove
                                </Button>
                            </ConfirmDialog>
                        </div>
                    </div>
                </SettingsCard>
            )}
            {data && (!data.hasToken || replacing) && (
                <SettingsCard
                    title="Bearer Token"
                    description={
                        <>
                            Open your app in the{" "}
                            <a
                                href="https://developer.x.com/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-foreground underline underline-offset-4"
                            >
                                X Developer Console
                            </a>{" "}
                            and copy the Bearer Token from Keys and Tokens.
                        </>
                    }
                >
                    <form autoComplete="off" onSubmit={save} className="space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="x-bearer-token">{replacing ? "New token" : "Token"}</Label>
                            <Input
                                ref={input}
                                id="x-bearer-token"
                                type="password"
                                autoComplete="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                required
                                autoFocus={replacing}
                                disabled={!!pending}
                                aria-describedby="x-token-help"
                                placeholder="Paste your Bearer Token"
                                onChange={event => setHasInput(!!event.target.value.trim())}
                            />
                            <p id="x-token-help" className="text-xs text-muted-foreground">
                                Hearth encrypts your token on the server.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button type="submit" disabled={!!pending || !hasInput}>
                                {pending === "save" && <Spinner />}
                                {pending === "save" ? "Saving…" : "Save token"}
                            </Button>
                            {replacing && (
                                <Button type="button" variant="ghost" disabled={!!pending} onClick={closeForm}>
                                    Cancel
                                </Button>
                            )}
                        </div>
                    </form>
                </SettingsCard>
            )}
        </SettingsSection>
    );
}
