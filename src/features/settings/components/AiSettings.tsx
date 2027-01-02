import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useResource } from "../hooks/useResource";
import { errorMessage, requestJson } from "../request";
import { settingsTheme } from "../theme";
import ConfirmDialog from "./ConfirmDialog";
import { SettingsCard, SettingsError, SettingsLoading, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

interface SavedAiSettings {
    provider: string | null;
    hasApiKey: boolean;
    maskedKey?: string | null;
}

const providers = [
    { value: "anthropic", label: "Anthropic (Claude)" },
    { value: "openai", label: "OpenAI (GPT)" },
    { value: "google", label: "Google (Gemini)" },
    { value: "mistral", label: "Mistral" },
    { value: "groq", label: "Groq" },
    { value: "openrouter", label: "OpenRouter" },
];

export default function AiSettings() {
    const { data: saved, setData: setSaved, error, reload, loading } = useResource<SavedAiSettings>("/api/user/ai-settings");
    const [provider, setProvider] = useState("anthropic");
    const [apiKey, setApiKey] = useState("");
    const [showKey, setShowKey] = useState(false);
    const [pending, setPending] = useState<"save" | "remove" | null>(null);
    const savedProvider = saved?.provider || "anthropic";

    useEffect(() => setProvider(savedProvider), [savedProvider]);

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        const key = apiKey.trim();
        setPending("save");
        try {
            await requestJson("/api/user/ai-settings", "POST", { provider, ...(key && { apiKey: key }) });
            setSaved({ provider, hasApiKey: true, maskedKey: key ? "••••••••" + key.slice(-4) : saved?.maskedKey });
            setApiKey("");
            setShowKey(false);
            toast.success("AI settings saved");
        } catch (error) {
            toast.error("Could not save AI settings", { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    const remove = async () => {
        setPending("remove");
        try {
            await requestJson("/api/user/ai-settings", "DELETE");
            setSaved({ provider: null, hasApiKey: false });
            setApiKey("");
            toast.success("API key removed");
        } catch (error) {
            toast.error("Could not remove the API key", { description: errorMessage(error) });
        } finally {
            setPending(null);
        }
    };

    return (
        <SettingsSection title="AI agent" description="Choose the model provider that powers the chat agent.">
            {loading && <SettingsLoading label="Loading AI settings" />}
            {error && <SettingsError title="Could not load AI settings" message={error} onRetry={reload} />}
            {saved && (
                <SettingsCard title="Model provider" description="Hearth encrypts your key and only uses it on the server for agent chat.">
                    <form autoComplete="off" onSubmit={save} className="space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="ai-provider">Provider</Label>
                            <Select value={provider} onValueChange={setProvider} disabled={!!pending}>
                                <SelectTrigger id="ai-provider"><SelectValue /></SelectTrigger>
                                <SelectContent className={settingsTheme}>
                                    {providers.map(({ value, label }) => (
                                        <SelectItem key={value} value={value}>{label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="ai-key">API key</Label>
                            <div className="relative">
                                <Input
                                    id="ai-key"
                                    type={showKey ? "text" : "password"}
                                    autoComplete="off"
                                    spellCheck={false}
                                    value={apiKey}
                                    onChange={event => setApiKey(event.target.value)}
                                    disabled={!!pending}
                                    aria-describedby={saved.hasApiKey ? "ai-key-help" : undefined}
                                    placeholder={saved.hasApiKey ? "Paste a new key to replace" : "Paste your API key"}
                                    className="pr-10"
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="absolute right-0 top-0 text-muted-foreground hover:bg-transparent"
                                    aria-label={showKey ? "Hide API key" : "Show API key"}
                                    onClick={() => setShowKey(!showKey)}
                                >
                                    {showKey ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                                </Button>
                            </div>
                            {saved.hasApiKey && (
                                <p id="ai-key-help" className="text-xs text-muted-foreground">
                                    {saved.maskedKey
                                        ? <>Saved key: <span className="font-mono">{saved.maskedKey}</span></>
                                        : "A key is saved, but Hearth could not read it. Paste it again to fix this."}
                                </p>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button type="submit" disabled={!!pending || (!apiKey.trim() && (!saved.hasApiKey || provider === savedProvider))}>
                                {pending === "save" && <Spinner />}
                                {pending === "save" ? "Saving…" : "Save"}
                            </Button>
                            {saved.hasApiKey && (
                                <ConfirmDialog
                                    title="Remove your API key?"
                                    description="The chat agent will stop using this provider until you add a key again."
                                    action="Remove key"
                                    onConfirm={remove}
                                >
                                    <Button type="button" variant="ghost" disabled={!!pending}>
                                        {pending === "remove" && <Spinner />}
                                        Remove key
                                    </Button>
                                </ConfirmDialog>
                            )}
                        </div>
                    </form>
                </SettingsCard>
            )}
        </SettingsSection>
    );
}
