import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPrivateMediaUrl } from "@/lib/storage-urls";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
type Source = "x" | "linkedin" | "profile";

// Determine the stored type from the bytes, never from an external name or header.
export function contactImageFormat(bytes: Buffer) {
    if (bytes.length < 12) return null;
    if (bytes.readUIntBE(0, 3) === 0xffd8ff) return { type: "image/jpeg", extension: "jpg" };
    if (bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a) {
        return { type: "image/png", extension: "png" };
    }
    if (/^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6))) return { type: "image/gif", extension: "gif" };
    if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") {
        return { type: "image/webp", extension: "webp" };
    }
    return null;
}

export function providerImageUrl(value: string | null | undefined, source: Source) {
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
        if (source !== "linkedin" && url.hostname === "pbs.twimg.com") return url.href;
        if (source !== "x" && url.hostname.endsWith(".licdn.com")) return url.href;
    } catch {
        return null;
    }
    return null;
}

function imageCandidates(imageUrl: string) {
    const candidates = new Set([imageUrl]);
    const url = new URL(imageUrl);
    if (url.hostname === "pbs.twimg.com" && url.pathname.startsWith("/profile_images/")) {
        for (const size of ["400x400", "normal", "bigger", ""]) {
            const variant = new URL(imageUrl);
            variant.pathname = url.pathname.replace(/_(normal|mini|bigger|\d+x\d+)\./, size ? `_${size}.` : ".");
            if (variant.searchParams.has("name")) variant.searchParams.set("name", size || "large");
            candidates.add(variant.href);
        }
    }
    return candidates;
}

async function readImage(response: Response) {
    if (!response.ok || Number(response.headers.get("content-length")) > MAX_IMAGE_BYTES) {
        await response.body?.cancel();
        return null;
    }
    if (!response.body) return null;

    // Bound the actual decoded stream as well as the declared length.
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return Buffer.concat(chunks, size);
        size += value.length;
        if (size > MAX_IMAGE_BYTES) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
}

export async function downloadAndStoreContactProfileImage(
    supabase: SupabaseClient,
    userId: string,
    peopleId: number,
    imageUrl: string | null | undefined,
    source: Source = "profile",
    mode: "replace" | "versioned" = "replace"
) {
    const trustedUrl = providerImageUrl(imageUrl, source);
    if (!trustedUrl) return null;
    const signal = AbortSignal.timeout(10000);
    for (const candidate of imageCandidates(trustedUrl)) {
        try {
            const response = await fetch(candidate, {
                signal,
                redirect: "error",
                cache: "no-store",
                headers: { Accept: "image/jpeg,image/png,image/webp,image/gif" },
            });
            const bytes = await readImage(response);
            if (!bytes) continue;
            const format = contactImageFormat(bytes);
            if (!format) continue;

            // Extension imports must win an optimistic database write before
            // changing what an existing profile URL displays.
            const suffix = mode === "versioned" ? `-${randomUUID()}` : "";
            const filename = `${userId}/${peopleId}/${source}_profile${suffix}.${format.extension}`;
            const { error } = await supabase.storage.from("contact-images")
                .upload(filename, bytes, { contentType: format.type, upsert: mode === "replace" });
            return error ? null : buildPrivateMediaUrl("contact-images", filename);
        } catch {
            // Profile photos are optional. Try the next size within the same deadline.
            if (signal.aborted) return null;
        }
    }
    return null;
}
