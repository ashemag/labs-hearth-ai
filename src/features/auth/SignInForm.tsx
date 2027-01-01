"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import HearthRoom from "@/components/hearth/HearthRoom";
import SmolderButton from "@/components/hearth/SmolderButton";
import styles from "@/components/hearth/hearth.module.css";
import { serviceUnavailable, submitEmail, type SignInResult } from "./requests";

type Result = { view: SignInResult; email: string };

const titles = {
  form: "Sign in",
  sent: "Check your email",
  "not-allowed": "Not on the list yet",
  "waitlist-joined": "Chat soon",
};

function ResultMessage({ view, email }: Result) {
  const address = <strong>{email}</strong>;
  const messages = {
    sent: <>We sent a magic link to {address}. Click the link to sign in.</>,
    "not-allowed": <>{address} isn&apos;t on our private beta list. Want to join the waitlist?</>,
    "waitlist-joined": <>We&apos;ll notify {address} when you get access. Thanks for your interest in Hearth.</>,
  };
  return messages[view];
}

export function SignInForm() {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    const url = new URL(window.location.href);
    const code = url.searchParams.get("error");
    if (code === null) return;

    setError(code === "service_unavailable"
      ? serviceUnavailable
      : "That sign-in link didn't work. Enter your email for a new one.");
    url.searchParams.delete("error");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    // Avoid opening the keyboard over the painting on touch screens.
    if (!result && window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus({ preventScroll: true });
    }
  }, [result]);

  async function submit(email: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    const outcome = await submitEmail(result ? "waitlist" : "sign-in", email);
    if (typeof outcome === "string") {
      setResult({ view: outcome, email });
    } else {
      setError(outcome.error);
    }
    setPending(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Read the submitted value directly so browser autofill works without a change event.
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim().toLowerCase();
    void submit(email);
  }

  function reset() {
    setError(null);
    setResult(null);
  }

  const errorMessage = error && <p id="sign-in-error" role="alert" className={styles.error}>{error}</p>;

  return (
    <HearthRoom title={titles[result?.view ?? "form"]}>
      <p className={styles.note} aria-live="polite" aria-atomic="true">
        {result ? <ResultMessage {...result} /> : <>We&apos;ll email you a link.</>}
      </p>
      {!result ? (
        <form method="post" onSubmit={handleSubmit} className={styles.form}>
          <input
            ref={input}
            type="email"
            name="email"
            aria-label="Email"
            aria-describedby={error ? "sign-in-error" : undefined}
            autoComplete="email"
            placeholder="you@company.com"
            required
            readOnly={pending}
            className={styles.field}
          />
          {errorMessage}
          <SmolderButton type="submit" disabled={!ready} busy={pending}>
            {pending ? "Kindling..." : "Continue"}
          </SmolderButton>
        </form>
      ) : (
        <>
          {result.view === "not-allowed" && (
            <>
              {errorMessage}
              <SmolderButton type="button" onClick={() => submit(result.email)} busy={pending}>
                {pending ? "Joining..." : "Join waitlist"}
              </SmolderButton>
            </>
          )}
          <button type="button" disabled={pending} onClick={reset} className={styles.quiet}>
            {result.view === "waitlist-joined" ? "Back to sign in"
              : result.view === "not-allowed" ? "Try a different email" : "Use a different email"}
          </button>
        </>
      )}
    </HearthRoom>
  );
}
