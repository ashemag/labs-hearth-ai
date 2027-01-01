"use client";

import { User } from "@supabase/supabase-js";
import { SignOutButton } from "@/features/auth/SignOutButton";

interface AppHomeProps {
  user: User;
}

export default function AppHome({ user }: AppHomeProps) {
  void user;

  return (
    <div className="min-h-screen bg-white">
      {/* Sign Out Button - Top Right */}
      <div className="absolute top-6 right-8">
        <SignOutButton
          className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors"
        >
          Sign Out
        </SignOutButton>
      </div>
    </div>
  );
}
