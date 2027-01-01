"use client";

import { useEffect, useRef, useState } from "react";
import AuthHandler from "@/components/AuthHandler";
import HearthRoom from "@/components/hearth/HearthRoom";
import SmolderButton from "@/components/hearth/SmolderButton";
import styles from "@/components/hearth/hearth.module.css";

type ViewState = "form" | "sent" | "not-allowed" | "waitlist-joined";

const GENERIC_ERROR = "Something went wrong. Please try again.";

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<ViewState>("form");
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Failed magic links land here with ?error=. Show our own wording rather
    // than echoing text from the URL.
    if (new URLSearchParams(window.location.search).has("error")) {
      setError("That sign-in link didn't work. Enter your email for a new one.");
    }
  }, []);

  useEffect(() => {
    // On touch screens this would open the keyboard over the page
    if (view === "form" && window.matchMedia("(pointer: fine)").matches) {
      emailInputRef.current?.focus({ preventScroll: true });
    }
  }, [view]);

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Get email from input ref (more reliable with some browser automation)
    const emailValue = emailInputRef.current?.value || email;

    // Update state with ref value for display purposes
    if (emailValue && !email) {
      setEmail(emailValue);
    }

    try {
      // Send magic link via our custom API (uses Resend)
      const response = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailValue }),
      });

      const data = await response.json();

      if (response.ok) {
        setView("sent");
      } else if (data.error === 'not_allowed') {
        setView("not-allowed");
      } else {
        setError(data.error || GENERIC_ERROR);
      }
    } catch (err) {
      console.error("Magic link error:", err);
      setError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinWaitlist = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.toLowerCase() }),
      });

      if (response.ok) {
        setView("waitlist-joined");
      } else {
        const message = await response.text();
        console.error("Waitlist error:", message);
        setError(message || GENERIC_ERROR);
      }
    } catch (err) {
      console.error("Waitlist catch error:", err);
      setError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setView("form");
    setEmail("");
    setError(null);
  };

  const errorMessage = error && (
    <p id="sign-in-error" role="alert" className={styles.error}>
      {error}
    </p>
  );

  return (
    <>
      {/* Handle auth redirects from magic links */}
      <AuthHandler />

      <HearthRoom>
        {view === "form" && (
          <>
            <h1 className={styles.title}>Sign in</h1>
            <p className={styles.note}>We&apos;ll email you a link.</p>
            <form onSubmit={handleMagicLink} className={styles.form}>
              <input
                ref={emailInputRef}
                type="email"
                name="email"
                aria-label="Email"
                aria-describedby={error ? "sign-in-error" : undefined}
                autoComplete="email"
                placeholder="you@company.com"
                required
                defaultValue=""
                onChange={(e) => setEmail(e.target.value)}
                className={styles.field}
              />
              {errorMessage}
              <SmolderButton type="submit" busy={loading}>
                {loading ? "Kindling..." : "Continue"}
              </SmolderButton>
            </form>
          </>
        )}

        {view === "sent" && (
          <>
            <h1 className={styles.title}>Check your email</h1>
            <p className={styles.note}>
              We sent a magic link to <strong>{email}</strong>. Click the link to sign in.
            </p>
            <button type="button" onClick={resetForm} className={styles.quiet}>
              Use a different email
            </button>
          </>
        )}

        {view === "not-allowed" && (
          <>
            <h1 className={styles.title}>Not on the list yet</h1>
            <p className={styles.note}>
              <strong>{email}</strong> isn&apos;t on our private beta list. Want to join the waitlist?
            </p>
            {errorMessage}
            <SmolderButton type="button" onClick={handleJoinWaitlist} busy={loading}>
              {loading ? "Joining..." : "Join waitlist"}
            </SmolderButton>
            <button type="button" onClick={resetForm} className={styles.quiet}>
              Try a different email
            </button>
          </>
        )}

        {view === "waitlist-joined" && (
          <>
            <h1 className={styles.title}>Chat soon</h1>
            <p className={styles.note}>
              We&apos;ll notify <strong>{email}</strong> when you get access. Thanks for your interest in Hearth.
            </p>
            <button type="button" onClick={resetForm} className={styles.quiet}>
              Back to sign in
            </button>
          </>
        )}
      </HearthRoom>
    </>
  );
}
