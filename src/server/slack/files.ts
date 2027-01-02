import type { SlackFile } from "./webhook";

/** Only these messages are safe to display in a public Slack thread. */
export class ScreenshotError extends Error {}

const maxImageBytes = 20 * 1024 * 1024;
const supportedFormats = new Set(["image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"]);
const formatError = "Unsupported image format. Please upload a PNG, JPEG, GIF, or WebP image.";

function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (/^GIF8[79]a/.test(bytes.toString("latin1", 0, 6))) return "image/gif";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  throw new ScreenshotError(formatError);
}

async function readImage(response: Response) {
  if (!response.ok || !response.body) throw new Error("File unavailable");
  const reader = response.body.getReader();
  let total = 0;
  const chunks: Uint8Array[] = [];
  const checkSize = async (length: number) => {
    if (length > maxImageBytes) {
      await reader.cancel();
      throw new ScreenshotError("Please upload an image under 20 MB.");
    }
  };

  await checkSize(Number(response.headers.get("Content-Length")));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    await checkSize(total);
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks, total);
  return `data:${imageType(bytes)};base64,${bytes.toString("base64")}`;
}

function validateFileOrigin(url: URL, initial: boolean) {
  const { protocol, hostname, port, username, password } = url;
  const privateHost = hostname === "files.slack.com" || hostname === "files-origin.slack.com";
  const cdn = hostname.endsWith(".slack-edge.com") || hostname.endsWith(".slack-files.com");
  if (protocol !== "https:" || port || username || password || (!privateHost && (initial || !cdn))) {
    throw new Error("Unexpected file origin");
  }
}

export async function downloadScreenshot(files: SlackFile[], token: () => Promise<string>) {
  const image = files.find(
    (file) => file.mimetype?.startsWith("image/") || supportedFormats.has(`image/${file.filetype}`),
  );
  if (!image) throw new ScreenshotError("No image file found in the message.");
  if (image.mimetype && !supportedFormats.has(image.mimetype)) throw new ScreenshotError(formatError);
  const source = image.url_private_download || image.url_private;
  if (!source) throw new Error("Missing file URL");

  let url = new URL(source);
  const signal = AbortSignal.timeout(15_000);
  for (let hop = 0; hop <= 5; hop++) {
    validateFileOrigin(url, hop === 0);
    const response = await fetch(url, {
      headers: hop === 0 ? { Authorization: `Bearer ${await token()}` } : undefined,
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    if (response.ok) return readImage(response);
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location || response.status < 300 || response.status >= 400) break;
    url = new URL(location, url);
  }
  throw new Error("Slack file download failed");
}
