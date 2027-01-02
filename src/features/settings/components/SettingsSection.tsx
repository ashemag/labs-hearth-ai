import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

interface SettingsSectionProps {
    title: string;
    description: ReactNode;
    children: ReactNode;
}

export function SettingsSection({ title, description, children }: SettingsSectionProps) {
    return (
        <section aria-labelledby="settings-section-title" className="space-y-6">
            <div className="space-y-1">
                <h2 id="settings-section-title" className="text-lg font-medium">{title}</h2>
                <p className="text-sm text-muted-foreground">{description}</p>
            </div>
            <Separator />
            {children}
        </section>
    );
}

interface SettingsCardProps {
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    children?: ReactNode;
}

export function SettingsCard({ title, description, action, children }: SettingsCardProps) {
    return (
        <Card className="shadow-none">
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
                <div className="min-w-[12rem] flex-1 space-y-1.5">
                    <CardTitle><h3 className="text-base">{title}</h3></CardTitle>
                    {description && <CardDescription>{description}</CardDescription>}
                </div>
                {action}
            </CardHeader>
            {children && <CardContent>{children}</CardContent>}
        </Card>
    );
}

export function SettingsEmpty({ icon, title, description }: { icon: ReactNode; title: string; description?: string }) {
    return (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center text-muted-foreground">
            {icon}
            <p className="text-sm font-medium text-foreground">{title}</p>
            {description && <p className="text-sm">{description}</p>}
        </div>
    );
}

export function SettingsLoading({ label }: { label: string }) {
    return (
        <div role="status" className="space-y-4 rounded-xl border p-6">
            <span className="sr-only">{label}</span>
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-2/3" />
        </div>
    );
}

export function SettingsError({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
    return (
        <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>{title}</AlertTitle>
            <AlertDescription>
                <p>{message}</p>
                <Button variant="outline" size="sm" className="mt-3 text-foreground" onClick={onRetry}>
                    Try again
                </Button>
            </AlertDescription>
        </Alert>
    );
}
