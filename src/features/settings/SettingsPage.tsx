"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, AtSign, Calendar, Hash, MessageSquare, Sparkles, User } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import AiSettings from "./components/AiSettings";
import CalendarSettings from "./components/CalendarSettings";
import ImessageSettings from "./components/ImessageSettings";
import ProfileSettings from "./components/ProfileSettings";
import SlackSettings from "./components/SlackSettings";
import XSettings from "./components/XSettings";
import { useProfile } from "./hooks/useProfile";
import { settingsTheme } from "./theme";

const tabs = [
    { id: "profile", label: "Profile", icon: User },
    { id: "ai", label: "AI agent", icon: Sparkles },
    { id: "x", label: "X API", icon: AtSign },
    { id: "slack", label: "Slack", icon: Hash },
    { id: "imessage", label: "iMessage", icon: MessageSquare },
    { id: "calendar", label: "Calendar", icon: Calendar },
] as const;

export default function SettingsPage() {
    const searchParams = useSearchParams();
    const urlTab = tabs.find(tab => tab.id === searchParams.get("tab"))?.id ?? "profile";
    const [activeTab, setActiveTab] = useState(urlTab);
    const profile = useProfile();

    // Follow the back button and links from other pages.
    useEffect(() => setActiveTab(urlTab), [urlTab]);

    // On small screens the tabs scroll sideways, so keep the current one in view.
    const nav = useRef<HTMLElement>(null);
    useEffect(() => {
        const tab = nav.current?.querySelector<HTMLElement>("[aria-current]");
        if (nav.current && tab) nav.current.scrollLeft = tab.offsetLeft - (nav.current.clientWidth - tab.offsetWidth) / 2;
    }, [activeTab]);

    return (
        <div className={cn(settingsTheme, "min-h-screen bg-background")}>
            <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-8 sm:pt-10">
                <Link
                    href="/app/rolodex"
                    className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2.5 text-muted-foreground")}
                >
                    <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                    Back to Rolodex
                </Link>
                <h1 className="mt-4 text-2xl font-semibold tracking-tight">Settings</h1>

                <div className="mt-6 flex flex-col gap-8 md:mt-8 md:flex-row md:gap-10">
                    <nav ref={nav} aria-label="Settings" className="relative -mx-4 overflow-x-auto px-4 py-1 sm:-mx-8 sm:px-8 md:mx-0 md:w-44 md:shrink-0 md:overflow-visible md:p-0">
                        <ul className="flex w-max gap-1 md:sticky md:w-auto md:top-10 md:flex-col">
                            {tabs.map(({ id, label, icon: Icon }) => (
                                <li key={id}>
                                    <Link
                                        href={`/app/settings?tab=${id}`}
                                        scroll={false}
                                        prefetch={false}
                                        aria-current={activeTab === id ? "page" : undefined}
                                        onClick={event => {
                                            // Switch right away, unless the link is opening in a new tab or window.
                                            if (!event.metaKey && !event.ctrlKey && !event.shiftKey) setActiveTab(id);
                                        }}
                                        className={cn(
                                            buttonVariants({ variant: "ghost" }),
                                            "justify-start gap-2 md:w-full",
                                            activeTab === id ? "bg-muted hover:bg-muted" : "text-muted-foreground"
                                        )}
                                    >
                                        <Icon aria-hidden="true" className="h-4 w-4" />
                                        {label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>

                    <div className="min-w-0 flex-1 md:max-w-2xl">
                        {activeTab === "profile" && <ProfileSettings profile={profile} />}
                        {activeTab === "ai" && <AiSettings />}
                        {activeTab === "x" && <XSettings />}
                        {activeTab === "slack" && <SlackSettings />}
                        {activeTab === "imessage" && <ImessageSettings />}
                        {activeTab === "calendar" && (
                            <CalendarSettings
                                profile={profile}
                                syncing={searchParams.get("sync") === "background"}
                                connectError={searchParams.get("error")}
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
