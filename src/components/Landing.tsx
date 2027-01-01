"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AuthHandler from "@/components/AuthHandler";
import EmberButton from "@/components/hearth/EmberButton";
import HearthStage from "@/components/hearth/HearthStage";
import { igniteHearth } from "@/components/hearth/hearthField";
import styles from "@/components/hearth/hearth.module.css";

export default function Landing() {
  const router = useRouter();
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    router.prefetch("/sign-in");
  }, [router]);

  const handleSignIn = async () => {
    igniteHearth();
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
    // Client-side navigation keeps the network running across the two pages
    router.push('/sign-in');
  };

  return (
    <HearthStage step="landing">
      {/* Handle auth redirects from magic links */}
      <AuthHandler />
      <h1 className={styles.title}>Your Second Brain for Your People</h1>
      <p className={styles.lede}>Relational Intelligence</p>
      <div className={styles.actions}>
        <EmberButton onClick={handleSignIn} busy={signingIn}>
          {signingIn ? "Kindling..." : "Play with Fire"}
        </EmberButton>
      </div>
    </HearthStage>
  );
}
