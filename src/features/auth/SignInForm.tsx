"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignInButton } from "./SignInButton";
import { serviceUnavailable, submitEmail, type SignInResult } from "./requests";

type Result = { view: SignInResult; email: string };

function ResultMessage({ view, email }: Result) {
  const address = <span className="font-medium break-all">{email}</span>;
  const messages = {
    sent: {
      title: "Check your email",
      message: <>We sent a magic link to {address}</>,
      hint: "Click the link to sign in",
    },
    "not-allowed": {
      title: "Not on the list yet",
      message: <>{address} isn&apos;t on our private beta list.</>,
      hint: "Want to join the waitlist?",
    },
    "waitlist-joined": {
      title: "Chat soon",
      message: <>We&apos;ll notify {address} when you get access.</>,
      hint: "Thanks for your interest in Hearth",
    },
  };
  const { title, message, hint } = messages[view];

  return (
    <div className="text-center mb-6 text-gray-500 text-embossed">
      <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
      <p className="mt-3 text-sm">{message}</p>
      <p className="mt-1 text-sm">{hint}</p>
    </div>
  );
}

export function SignInForm() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("error");
    if (!code) return;

    setError(
      code === "service_unavailable"
        ? serviceUnavailable
        : "Could not authenticate. Please request a new sign-in link.",
    );
    url.searchParams.delete("error");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    // Read the submitted value so browser autofill works even without a change event.
    const email =
      result?.email ??
      String(new FormData(event.currentTarget).get("email") ?? "")
        .trim()
        .toLowerCase();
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

  function reset() {
    setError(null);
    setResult(null);
  }

  return (
    <>
      <div aria-live="polite" aria-atomic="true">
        {result ? (
          <ResultMessage {...result} />
        ) : (
          <div className="text-center mb-8 text-gray-500 text-embossed">
            <h1 className="text-2xl font-medium tracking-tight">Sign in</h1>
            <p className="mt-2 text-sm">Play with Fire</p>
          </div>
        )}
      </div>

      {(!result || result.view === "not-allowed") && (
        <form method="post" onSubmit={handleSubmit} className="space-y-5">
          {!result && (
            <div className="space-y-2">
              <Label htmlFor="email" className="text-xs uppercase tracking-wider font-medium text-gray-500">
                Email
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
                readOnly={pending}
                aria-describedby={error ? "sign-in-error" : undefined}
                className="h-12 border border-gray-400/30 transition-all bg-white"
              />
            </div>
          )}
          {error && (
            <p
              id="sign-in-error"
              role="alert"
              className="p-3 rounded-lg bg-red-50/80 border border-red-200/50 text-sm text-red-700"
            >
              {error}
            </p>
          )}
          <SignInButton
            label={result ? "Join waitlist" : "Continue"}
            pendingLabel={result ? "Joining..." : "Checking..."}
            pending={pending}
          />
        </form>
      )}

      {result && (
        <div className="mt-3 text-center">
          <button
            type="button"
            disabled={pending}
            onClick={reset}
            className="text-sm text-gray-500 transition-opacity hover:opacity-70 disabled:opacity-50"
          >
            {result.view === "waitlist-joined" ? "Back to sign in" : "Use a different email"}
          </button>
        </div>
      )}
    </>
  );
}
