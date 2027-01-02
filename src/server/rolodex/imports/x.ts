import { NextResponse } from "next/server";
import { normalizeLocation } from "@/lib/location/normalize";
import { extractXUsername } from "@/lib/x/username";
import { badRequest, readJsonObject, requiredString, withUser, type ServerSupabaseClient } from "@/server/api/route";
import { findXProfile } from "../contacts/lookup";
import { nullableText } from "../validation";
import { sanitizeXBio } from "../x-profile";
import { importContact } from "./shared";

function websiteUrl(value: unknown) {
    const text = nullableText(value, "website");
    if (!text) return;
    try {
        const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
        if (url.username || url.password) return;
        return url.href;
    } catch {
        // X sometimes displays a shortened label instead of a usable URL.
        return;
    }
}

// This import receives profile data from the extension and uses no X API credits.
export async function importXContact(supabase: ServerSupabaseClient, userId: string, body: Record<string, unknown>) {
    const username = extractXUsername(requiredString(body.username, "Username"));
    if (!username) badRequest("Invalid X handle or URL");
    const name = nullableText(body.name, "name");
    const rawLocation = nullableText(body.location, "location");
    const location = normalizeLocation(rawLocation);
    const bio = sanitizeXBio(nullableText(body.bio, "bio"), location || rawLocation);
    const website = websiteUrl(body.website);
    const match = await findXProfile(supabase, userId, username);

    return importContact(supabase, userId, {
        source: "x",
        match,
        name,
        displayName: name || `@${username}`,
        image: nullableText(body.profileImageUrl, "profileImageUrl"),
        note: nullableText(body.note, "note"),
        automaticNote: nullableText(body.pinnedTweet, "pinnedTweet"),
        bio,
        location,
        website,
        fields: {
            username,
            // A stable placeholder makes concurrent imports hit the per-user
            // unique constraint. Never overwrite a real ID supplied by X.
            x_user_id: match ? undefined : `ext_${username}`,
            display_name: name || undefined,
            bio: bio || undefined,
            location: location || undefined,
            website_url: website,
        },
    });
}

export const POST = withUser(async (req, { supabase, user }) =>
    NextResponse.json(await importXContact(supabase, user.id, await readJsonObject(req)))
);
