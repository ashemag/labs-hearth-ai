"use client";

import { useEffect, useRef, useState } from "react";
import AuthHandler from "@/components/AuthHandler";
import EmberButton from "@/components/hearth/EmberButton";
import HearthStage from "@/components/hearth/HearthStage";
import { igniteHearth, sendSparks, stokeHearth } from "@/components/hearth/hearthField";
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
    sendSparks(14);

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
        igniteHearth();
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
      stokeHearth(0);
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
        igniteHearth();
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
      stokeHearth(0);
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

      <HearthStage step={view}>
        {view === "form" && (
          <>
            <h1 className={styles.title}>Play with Fire</h1>
            <p className={styles.lede}>Enter your email and we&apos;ll send you a sign-in link.</p>
            <form onSubmit={handleMagicLink} className={styles.actions}>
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
                onChange={(e) => {
                  setEmail(e.target.value);
                  sendSparks(1);
                }}
                className={styles.field}
              />
              {errorMessage}
              <EmberButton type="submit" wide busy={loading}>
                {loading ? "Kindling..." : "Continue"}
              </EmberButton>
            </form>
          </>
        )}

        {view === "sent" && (
          <>
            <h1 className={styles.title}>Check your email</h1>
            <p className={styles.lede}>
              We sent a magic link to <strong>{email}</strong>. Click the link to sign in.
            </p>
            <div className={styles.actions}>
              <button type="button" onClick={resetForm} className={styles.quiet}>
                Use a different email
              </button>
            </div>
          </>
        )}

        {view === "not-allowed" && (
          <>
            <h1 className={styles.title}>Not on the list yet</h1>
            <p className={styles.lede}>
              <strong>{email}</strong> isn&apos;t on our private beta list. Want to join the waitlist?
            </p>
            <div className={styles.actions}>
              {errorMessage}
              <EmberButton type="button" wide onClick={handleJoinWaitlist} busy={loading}>
                {loading ? "Joining..." : "Join waitlist"}
              </EmberButton>
              <button type="button" onClick={resetForm} className={styles.quiet}>
                Try a different email
              </button>
            </div>
          </>
        )}

        {view === "waitlist-joined" && (
          <>
            <h1 className={styles.title}>Chat soon</h1>
            <p className={styles.lede}>
              We&apos;ll notify <strong>{email}</strong> when you get access. Thanks for your interest in Hearth.
            </p>
            <div className={styles.actions}>
              <button type="button" onClick={resetForm} className={styles.quiet}>
                Back to sign in
              </button>
            </div>
          </>
        )}
      </HearthStage>
    </>
  );
}
