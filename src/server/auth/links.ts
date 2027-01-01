const productionOrigin = "https://labs.hearth.ai";
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const nativePaths = ["/auth/electron-callback", "/auth/ios-callback"];

// Next normalizes loopback URLs to localhost. Keep the browser's original
// loopback host and port so a callback sets cookies on the correct origin.
export function getLocalOrigin(request: Request) {
  if (process.env.NODE_ENV !== "development") return null;

  const url = new URL(request.url);
  if (!["http:", "https:"].includes(url.protocol) || !loopbackHosts.has(url.hostname)) return null;
  const host = request.headers.get("host")?.toLowerCase();
  const port = url.port ? `:${url.port}` : "";
  for (const hostname of loopbackHosts) {
    if (host === hostname + port) return `${url.protocol}//${host}`;
  }
  return null;
}

export function getAppOrigin(request: Request) {
  const local = getLocalOrigin(request);
  if (local) return local;

  // Never construct an emailed link from an arbitrary Host or forwarded header.
  const configured = new URL(process.env.NEXT_PUBLIC_APP_URL || productionOrigin);
  if (configured.protocol === "https:" || (configured.protocol === "http:" && loopbackHosts.has(configured.hostname))) {
    return configured.origin;
  }
  throw new Error("Invalid NEXT_PUBLIC_APP_URL");
}

export function nativeCallback(origin: string, redirectTo: unknown) {
  return nativePaths.map((path) => origin + path).find((url) => url === redirectTo);
}

export function buildWebMagicLink(origin: string, tokenHash: string) {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", "email");
  return url.toString();
}

type Credential = { code: string } | { token_hash: string; type: "email" | "magiclink" };

export function readCredential(params: URLSearchParams): Credential | null {
  const code = params.get("code");
  const token = params.get("token_hash");
  const type = params.get("type");
  if (params.has("error") || (code && token)) return null;
  if (code) return { code };
  if (token && (type === "email" || type === "magiclink")) return { token_hash: token, type };
  return null;
}

export function postLoginUrl(origin: string, next: string | null) {
  const home = new URL("/", origin);
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) return home;

  const url = new URL(next, home);
  if (url.origin !== home.origin) return home;
  if (["/onboarding", "/payment", "/welcome", "/app"].includes(url.pathname) || url.pathname.startsWith("/app/")) {
    return url;
  }
  return home;
}
