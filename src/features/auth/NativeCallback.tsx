"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const apps = {
  electron: { name: "Hearth iMessage", scheme: "hearth-sync" },
  ios: { name: "Hearth Simple", scheme: "hearth-simple" },
};

export function NativeCallback({ app }: { app: keyof typeof apps }) {
  const { name, scheme } = apps[app];
  const target = useRef<string>();
  const [status, setStatus] = useState<"loading" | "opening" | "retry" | "invalid">("loading");

  useEffect(() => {
    if (!target.current) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      window.history.replaceState(window.history.state, "", window.location.pathname);
      const access = params.get("access_token");
      const refresh = params.get("refresh_token");
      if (params.has("error") || !access || !refresh) {
        setStatus("invalid");
        return;
      }

      const tokens = new URLSearchParams({ access_token: access, refresh_token: refresh });
      target.current = `${scheme}://callback#${tokens}`;
      setStatus("opening");
      window.location.assign(target.current);
    }

    const timeout = window.setTimeout(() => setStatus("retry"), 3000);
    return () => window.clearTimeout(timeout);
  }, [scheme]);

  const title = {
    loading: "Signing you in…",
    opening: `Opening ${name}…`,
    retry: `Open ${name}`,
    invalid: "Could not sign in",
  }[status];

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="max-w-md w-full p-8 bg-white rounded-2xl shadow-lg text-center" role="status">
        <h1 className="text-xl font-semibold text-gray-900 mb-2">{title}</h1>
        {status === "loading" && <p className="text-gray-500">Please wait</p>}
        {status === "invalid" && <p className="text-gray-500">Please request a new sign-in link in {name}.</p>}
        {(status === "opening" || status === "retry") && (
          <>
            <p className="text-gray-500 mb-4">If nothing happens, make sure the app is installed.</p>
            <button
              type="button"
              onClick={() => target.current && window.location.assign(target.current)}
              className="px-6 py-3 bg-gray-900 text-white rounded-lg font-medium hover:bg-gray-800"
            >
              Open {name}
            </button>
          </>
        )}
        {(status === "retry" || status === "invalid") && (
          <Link href="/" prefetch={false} className="block mt-4 text-sm text-gray-600 underline">Go to Hearth</Link>
        )}
      </div>
    </div>
  );
}
