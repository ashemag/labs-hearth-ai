import { useRef, useState } from "react";
import { Camera, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { smartCropImageToSquare } from "@/lib/smart-image-crop";
import { addEmails, normalizeEmail } from "../emails";
import type { Profile } from "../hooks/useProfile";
import { errorMessage, requestJson } from "@/lib/request";
import { SettingsCard, SettingsError, SettingsSection } from "./SettingsSection";
import Spinner from "./Spinner";

export default function ProfileSettings({ profile }: { profile: Profile }) {
    const { user, setAvatarUrl, linkedEmails, savingEmails, updateLinkedEmails } = profile;
    const fileInput = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [newEmail, setNewEmail] = useState("");
    const signInEmail = normalizeEmail(user?.email ?? "");

    if (profile.loadError) {
        return <SettingsError title="Could not load your profile" message={profile.loadError} onRetry={profile.retry} />;
    }

    const uploadAvatar = async (file: File) => {
        setUploading(true);
        try {
            const form = new FormData();
            form.append("file", await smartCropImageToSquare(file));
            const { avatarUrl } = await requestJson<{ avatarUrl: string }>("/api/user/profile", "POST", form);
            setAvatarUrl(avatarUrl);
            toast.success("Photo updated");
        } catch (error) {
            toast.error("Could not update your photo", { description: errorMessage(error) });
        } finally {
            setUploading(false);
        }
    };

    const addEmail = async (event: React.FormEvent) => {
        event.preventDefault();
        try {
            await updateLinkedEmails(emails => addEmails(emails, [newEmail]));
            setNewEmail("");
        } catch (error) {
            toast.error("Could not add that address", { description: errorMessage(error) });
        }
    };

    const removeEmail = async (email: string) => {
        try {
            await updateLinkedEmails(emails => emails.filter(saved => saved !== email));
        } catch (error) {
            toast.error("Could not remove that address", { description: errorMessage(error) });
        }
    };

    return (
        <SettingsSection title="Profile" description="Your photo and the addresses that belong to you.">
            <SettingsCard title="Account">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                    <UserAvatar key={user?.customAvatarUrl} user={user} />
                    <div className="min-w-0 flex-1">
                        {user ? (
                            <>
                                {user.fullName && <p className="truncate font-medium">{user.fullName}</p>}
                                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                            </>
                        ) : (
                            <div className="space-y-2">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-4 w-48" />
                            </div>
                        )}
                    </div>
                    <div>
                        <input
                            ref={fileInput}
                            type="file"
                            aria-label="Profile photo"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            onChange={event => {
                                const file = event.target.files?.[0];
                                // Clear the input so picking the same file again still counts as a change.
                                event.target.value = "";
                                if (file) void uploadAvatar(file);
                            }}
                        />
                        <Button variant="outline" disabled={!user || uploading} onClick={() => fileInput.current?.click()}>
                            {uploading ? <Spinner /> : <Camera aria-hidden="true" className="h-4 w-4" />}
                            {uploading ? "Uploading…" : "Change photo"}
                        </Button>
                        <p className="mt-2 text-xs text-muted-foreground">JPG, PNG, WebP or GIF, up to 5 MB</p>
                    </div>
                </div>
            </SettingsCard>

            <SettingsCard
                title="Your email addresses"
                description="Hearth skips these when it matches calendar guests to contacts."
            >
                {linkedEmails && linkedEmails.length > 0 && (
                    <ul className="mb-4 divide-y">
                        {linkedEmails.map(email => (
                            <li key={email} className="flex min-h-[2.75rem] items-center gap-2 py-1">
                                <span className="min-w-0 flex-1 truncate text-sm">{email}</span>
                                {email === signInEmail ? (
                                    <Badge variant="secondary">Sign-in</Badge>
                                ) : (
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="text-muted-foreground"
                                        aria-label={`Remove ${email}`}
                                        disabled={savingEmails}
                                        onClick={() => void removeEmail(email)}
                                    >
                                        <X aria-hidden="true" className="h-4 w-4" />
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                <form onSubmit={addEmail} className="space-y-2">
                    <Label htmlFor="new-email">Add an address</Label>
                    <div className="flex gap-2">
                        <Input
                            id="new-email"
                            type="email"
                            autoComplete="email"
                            disabled={!linkedEmails || savingEmails}
                            required
                            value={newEmail}
                            onChange={event => setNewEmail(event.target.value)}
                            placeholder="you@example.com"
                        />
                        <Button type="submit" variant="secondary" disabled={!linkedEmails || savingEmails || !newEmail.trim()}>
                            {savingEmails ? <Spinner /> : <Plus aria-hidden="true" className="h-4 w-4" />}
                            Add
                        </Button>
                    </div>
                </form>
            </SettingsCard>
        </SettingsSection>
    );
}

function UserAvatar({ user }: { user: Profile["user"] }) {
    const images = [user?.customAvatarUrl, user?.avatarUrl].filter((url): url is string => !!url);
    const [index, setIndex] = useState(0);

    return (
        <Avatar className="h-16 w-16">
            {images[index] && (
                <AvatarImage
                    src={images[index]}
                    alt="Your profile photo"
                    className="object-cover"
                    onLoadingStatusChange={status => {
                        if (status === "error") setIndex(current => current + 1);
                    }}
                />
            )}
            <AvatarFallback className="text-xl text-muted-foreground">
                {(user?.fullName || user?.email || "").charAt(0).toUpperCase()}
            </AvatarFallback>
        </Avatar>
    );
}
