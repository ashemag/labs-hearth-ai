import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ClipboardList, LogOut, Plus, Search, Settings, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SignOutButton } from "@/features/auth/SignOutButton";
import type { CurrentUser } from "@/features/auth/current-user";

const headerButton = "flex h-9 items-center justify-center gap-2 rounded-lg text-gray-500 outline-none transition-colors hover:bg-gray-50 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-gray-900";

interface HeaderProps {
    user: CurrentUser;
    onSearch: () => void;
    onTodos: () => void;
    onBoost: () => void;
    onAdd: () => void;
}

export default function RolodexHeader({ user, onSearch, onTodos, onBoost, onAdd }: HeaderProps) {
    return (
        <header className="sticky top-0 z-40 bg-white">
            <div className="flex h-[60px] items-center justify-between gap-4 px-5 sm:px-8">
                <Image
                    src="/brand/logo_square_new.png"
                    alt="Hearth"
                    width={28}
                    height={28}
                    className="object-contain"
                />

                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        aria-label="Search people"
                        onClick={onSearch}
                        className={`${headerButton} w-9 sm:w-auto sm:px-3`}
                    >
                        <Search className="h-4 w-4" />
                        <span className="hidden text-[13px] sm:inline">Search</span>
                        <kbd className="hidden font-sans text-xs sm:inline">⌘K</kbd>
                    </button>
                    <button type="button" aria-label="To dos" title="To dos" onClick={onTodos} className={`${headerButton} w-9`}>
                        <ClipboardList className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Confidence boost" title="Confidence boost" onClick={onBoost} className={`${headerButton} w-9`}>
                        <Sparkles className="h-4 w-4" />
                    </button>
                    <button
                        type="button"
                        onClick={onAdd}
                        className="ml-2 mr-3 flex h-8 items-center gap-1.5 rounded-full bg-gray-900 pl-2.5 pr-3.5 text-[13px] font-medium text-white outline-none transition-colors hover:bg-gray-700 focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                    </button>

                    <AccountMenu key={user.id} user={user} />
                </div>
            </div>
        </header>
    );
}

function AccountMenu({ user }: { user: CurrentUser }) {
    const avatars = [user.customAvatarUrl, user.avatarUrl].filter((url): url is string => !!url);
    const [index, setIndex] = useState(0);

    return (
        <Popover>
            <PopoverTrigger className="rounded-full focus-visible:ring-2 focus-visible:ring-gray-900" aria-label="Account menu">
                {avatars[index] ? (
                    <Image
                        src={avatars[index]}
                        alt=""
                        width={32}
                        height={32}
                        unoptimized
                        onError={() => setIndex((i) => i + 1)}
                        className="h-8 w-8 rounded-full object-cover shadow-sm"
                    />
                ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-gray-700 to-gray-900 text-sm font-semibold text-white shadow-sm">
                        {user.email?.charAt(0).toUpperCase() || "?"}
                    </span>
                )}
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={8} className="w-64 rounded-xl px-0 py-1 shadow-xl dark:bg-gray-900">
                <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800">
                    <p className="truncate text-sm font-medium">{user.fullName || "User"}</p>
                    <p className="truncate text-xs text-gray-500">{user.email}</p>
                </div>
                <div className="px-2 py-1">
                    <Link href="/app/settings" className={accountItem}>
                        <Settings className="h-4 w-4" />
                        Settings
                    </Link>
                </div>
                <div className="border-t border-gray-100 px-2 py-1 dark:border-gray-800">
                    <SignOutButton destination="/" className={accountItem}>
                        <LogOut className="h-4 w-4" />
                        Sign out
                    </SignOutButton>
                </div>
            </PopoverContent>
        </Popover>
    );
}

const accountItem = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800";
