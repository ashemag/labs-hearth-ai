"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AuthHandler from "@/components/AuthHandler";
import HearthRoom from "@/components/hearth/HearthRoom";
import SmolderButton from "@/components/hearth/SmolderButton";
import styles from "@/components/hearth/hearth.module.css";

export default function Landing() {
  const router = useRouter();
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    router.prefetch("/sign-in");
  }, [router]);

  const handleSignIn = async () => {
    setSigningIn(true);

    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocalhost) {
      // Auto sign-in for localhost
      try {
        const response = await fetch('/api/auth/dev-login', { method: 'POST' });
        const data = await response.json();
        if (data.url) {
          window.location.href = data.url;
          return;
        }
      } catch {
        // fall through to the sign-in page
      }
    }
    router.push('/sign-in');
  };

  return (
    <HearthRoom wide caption="Relational Intelligence">
      {/* Handle auth redirects from magic links */}
      <AuthHandler />
      <h1 className={styles.title}>Your Second Brain for Your People</h1>
      <SmolderButton onClick={handleSignIn} busy={signingIn}>
        {signingIn ? "Kindling..." : "Play with Fire"}
      </SmolderButton>
    </HearthRoom>
  );
}
