"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import HearthRoom from "@/components/hearth/HearthRoom";
import SmolderButton from "@/components/hearth/SmolderButton";
import styles from "@/components/hearth/hearth.module.css";

export default function Landing() {
  const router = useRouter();
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    router.prefetch("/sign-in");
  }, [router]);

  async function handleSignIn() {
    setSigningIn(true);
    if (process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) {
      try {
        const response = await fetch("/api/auth/dev-login", { method: "POST" });
        if (response.ok) {
          const { url } = await response.json();
          if (url) {
            window.location.assign(url);
            return;
          }
        }
      } catch {
        // Continue to email sign-in if the local shortcut isn't available.
      }
    }
    router.push("/sign-in");
  }

  return (
    <HearthRoom title="Your Second Brain for Your People">
      <p className={styles.note}>Relational Intelligence</p>
      <SmolderButton onClick={handleSignIn} busy={signingIn}>
        {signingIn ? "Kindling..." : "Play with Fire"}
      </SmolderButton>
    </HearthRoom>
  );
}
