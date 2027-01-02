import { NextResponse } from "next/server";
import { parseLinkedInUrl } from "@/lib/linkedin";
import { normalizeLocation } from "@/lib/location/normalize";
import { badRequest, readJsonObject, requiredString, withUser, type ServerSupabaseClient } from "@/server/api/route";
import { findLinkedInProfile } from "../contacts/linkedin";
import { nullableText } from "../validation";
import { importContact } from "./shared";

function entries(value: unknown, field: string): Record<string, unknown>[] {
    if (value == null) return [];
    if (!Array.isArray(value) || value.some(item => !item || typeof item !== "object" || Array.isArray(item))) {
        badRequest(`Invalid ${field}`);
    }
    return value;
}

function linkedInNote(body: Record<string, unknown>, url: string, headline?: string | null, location?: string | null) {
    const parts = ["📋 LinkedIn Profile Import", "—"];
    if (headline) parts.push(headline);
    if (location) parts.push(`📍 ${location}`);
    const about = nullableText(body.about, "about");
    if (about) parts.push("", "About:", about);

    const experience = entries(body.experience, "experience");
    if (experience.length) parts.push("", "Experience:");
    for (const item of experience) {
        const job = [nullableText(item.title, "title"), nullableText(item.company, "company")].filter(Boolean).join(" at ");
        const dates = nullableText(item.dates, "dates");
        if (job) parts.push(`• ${job}${dates ? ` (${dates})` : ""}`);
    }

    const education = entries(body.education, "education");
    if (education.length) parts.push("", "Education:");
    for (const item of education) {
        const school = nullableText(item.school, "school");
        const degree = nullableText(item.degree, "degree");
        if (school) parts.push(`• ${school}${degree ? ` - ${degree}` : ""}`);
    }

    return [...parts, "", url].join("\n");
}

export async function importLinkedInContact(supabase: ServerSupabaseClient, userId: string, body: Record<string, unknown>) {
    const name = requiredString(body.name, "Name");
    const address = parseLinkedInUrl(requiredString(body.linkedinUrl, "LinkedIn URL"));
    if (!address) badRequest("Invalid LinkedIn URL format");
    const headline = nullableText(body.headline, "headline");
    const location = normalizeLocation(nullableText(body.location, "location"));

    return importContact(supabase, userId, {
        source: "linkedin",
        name,
        displayName: name,
        image: nullableText(body.profileImageUrl, "profileImageUrl"),
        note: nullableText(body.note, "note"),
        automaticNote: linkedInNote(body, address.url, headline, location),
        bio: headline,
        location,
        fields: {
            linkedin_url: address.url,
            headline: headline || undefined,
            location: location || undefined,
        },
        match: await findLinkedInProfile(supabase, userId, address),
    });
}

export const POST = withUser(async (req, { supabase, user }) =>
    NextResponse.json(await importLinkedInContact(supabase, user.id, await readJsonObject(req)))
);
