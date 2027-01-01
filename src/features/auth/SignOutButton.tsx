"use client";

import { useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

interface SignOutButtonProps {
  children: ReactNode;
  className: string;
  destination?: "/" | "/sign-in";
}

export function SignOutButton({ children, className, destination = "/sign-in" }: SignOutButtonProps) {
  const [status, setStatus] = useState<"idle" | "pending" | "failed">("idle");

  async function signOut() {
    setStatus("pending");
    try {
      const { error } = await createClient().auth.signOut({ scope: "local" });
      if (error) throw error;
      // Discard any private pages in the router's client cache.
      window.location.replace(destination);
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button type="button" onClick={signOut} disabled={status === "pending"} className={className} aria-live="polite">
      {status === "pending" ? "Signing out…" : status === "failed" ? "Sign-out failed. Try again" : children}
    </button>
  );
}
