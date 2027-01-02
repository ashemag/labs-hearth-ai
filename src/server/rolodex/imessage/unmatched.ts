import { parseHandle, storedHandleValues } from "./handles";
import { NextResponse } from "next/server";
import { ApiError, badRequest, readJsonObject, requiredString, serverError, withUser, type ServerSupabaseClient } from "@/server/api/route";
import { getOwnedContact } from "../contacts/read";
import { insertPerson, rollbackNewPerson } from "../contacts/create";
import { nullableText, requiredRolodexId } from "../validation";
import { buildPrivateMediaUrl } from "@/lib/storage-urls";

// GET - Fetch unmatched iMessage handles (grouped by handle_id)
export const GET = withUser(async (_req, { supabase, user }) => {
    try {
        // Get all messages where people_id is null, grouped by handle_id
        const { data: messages, error } = await supabase
            .from("people_imessages")
            .select("handle_id, contact_name, message_date")
            .eq("user_id", user.id)
            .is("people_id", null);

        if (error) {
            return NextResponse.json({ error: "Failed to fetch unmatched messages" }, { status: 500 });
        }

        // Group by handle_id, count messages, and track most recent message
        const handleMap = new Map<string, { handle_id: string; contact_name: string | null; message_count: number; last_message_date: string | null }>();
        for (const msg of messages || []) {
            const existing = handleMap.get(msg.handle_id);
            if (existing) {
                existing.message_count++;
                // Prefer non-null contact_name
                if (!existing.contact_name && msg.contact_name) {
                    existing.contact_name = msg.contact_name;
                }
                // Track most recent message
                if (msg.message_date && (!existing.last_message_date || msg.message_date > existing.last_message_date)) {
                    existing.last_message_date = msg.message_date;
                }
            } else {
                handleMap.set(msg.handle_id, {
                    handle_id: msg.handle_id,
                    contact_name: msg.contact_name,
                    message_count: 1,
                    last_message_date: msg.message_date || null,
                });
            }
        }

        const unmatched = Array.from(handleMap.values()).sort((a, b) => {
            // Sort by most recent message first
            if (!a.last_message_date && !b.last_message_date) return 0;
            if (!a.last_message_date) return 1;
            if (!b.last_message_date) return -1;
            return b.last_message_date.localeCompare(a.last_message_date);
        });

        // Look up Apple contact images from storage
        const handleImages: Record<string, string> = {};

        // List all files in the user's handles directory once
        const { data: allHandleFiles } = await supabase.storage
            .from("contact-images")
            .list(`${user.id}/handles`, { limit: 1000 });

        const fileSet = new Set((allHandleFiles || []).map(f => f.name));

        for (const item of unmatched) {
            for (const ext of ["jpg", "png"]) {
                const fileName = `${item.handle_id}.${ext}`;
                if (fileSet.has(fileName)) {
                    const fullPath = `${user.id}/handles/${fileName}`;
                    handleImages[item.handle_id] = buildPrivateMediaUrl("contact-images", fullPath);
                    break;
                }
            }
        }

        return NextResponse.json({ unmatched, handleImages });
    } catch {
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
});

// Helper: upload base64 image to Supabase Storage and return private URL
async function uploadContactImage(
    supabase: ServerSupabaseClient,
    userId: string,
    contactId: number,
    imageBase64: string
): Promise<string | null> {
    try {
        // Parse data URI: "data:image/jpeg;base64,/9j/4AAQ..."
        const match = imageBase64.match(/^data:([^;]+);base64,(.+)$/);
        if (!match) return null;

        const mimeType = match[1];
        const base64Data = match[2];
        const ext = mimeType.split("/")[1] === "png" ? "png" : "jpg";
        const buffer = Buffer.from(base64Data, "base64");

        if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return null;

        const filename = `${userId}/${contactId}/profile.${ext}`;

        const { error: uploadError } = await supabase.storage
            .from("contact-images")
            .upload(filename, buffer, {
                contentType: mimeType,
                upsert: true,
            });

        if (uploadError) {
            return null;
        }

        return buildPrivateMediaUrl("contact-images", filename);
    } catch {
        return null;
    }
}

function parseAssignment(body: Record<string, unknown>) {
    const handleId = requiredString(body.handle_id, "handle_id");
    if (/[\\/]/.test(handleId)) badRequest("Invalid handle");
    const { type, value } = parseHandle(handleId);
    if (!value) badRequest("Invalid handle");
    const imageBase64 = nullableText(body.image_base64, "image_base64");
    return { handleId, type, value, imageBase64 };
}

async function alreadyLinked(
    supabase: ServerSupabaseClient,
    userId: string,
    handle: ReturnType<typeof parseAssignment>,
    peopleId?: number
) {
    const { data, error } = await supabase.from("people_contact_info").select("people_id")
        .eq("user_id", userId).eq("type", handle.type).in("value", storedHandleValues(handle));
    if (error) serverError("Failed to check contact info");
    // Sync defers shared identifiers to an explicit choice. Either existing
    // owner may be selected for these messages, but a third person may not.
    if (peopleId && data.some(row => row.people_id === peopleId)) return true;
    if (data.length) {
        const message = "This handle is already linked to an existing contact";
        throw new ApiError(message, 409, { error: message, existing_contact_id: data[0].people_id });
    }
    return false;
}

// Validate both the target account and potential conflicts before assigning any messages.
export async function linkHandleToContact(
    supabase: ServerSupabaseClient,
    userId: string,
    body: Record<string, unknown>,
    create: boolean
) {
    const handle = parseAssignment(body);
    const { handleId, type, value, imageBase64 } = handle;
    const existing = create ? null : await getOwnedContact(
        supabase, userId, requiredRolodexId(body.people_id, "people_id")
    );
    const linked = await alreadyLinked(supabase, userId, handle, existing?.id);
    const person = existing ?? await insertPerson(supabase, userId, requiredString(body.name, "name"));
    const peopleId = person.id;
    if (!linked) {
        const { error: infoError } = await supabase
            .from("people_contact_info")
            .insert({ user_id: userId, people_id: peopleId, type, value });
        if (infoError && infoError.code !== "23505") {
            if (create) await rollbackNewPerson(supabase, userId, peopleId);
            serverError("Failed to save contact info");
        }
    }

    const { error: updateError, count } = await supabase
        .from("people_imessages")
        .update({ people_id: peopleId }, { count: "exact" })
        .eq("user_id", userId)
        .eq("handle_id", handleId)
        .is("people_id", null);
    if (updateError) serverError("Failed to link messages");

    // Upload Apple contact image if provided (base64) or copy from handle storage
    if (!person.custom_profile_image_url) {
        if (imageBase64) {
            const imageUrl = await uploadContactImage(supabase, userId, peopleId, imageBase64);
            if (imageUrl) {
                await supabase
                    .from("people")
                    .update({ custom_profile_image_url: imageUrl })
                    .eq("id", peopleId)
                    .eq("user_id", userId)
                    .is("custom_profile_image_url", null);
            }
        } else {
            // Try to copy from handle image storage
            for (const ext of ["jpg", "png"]) {
                const srcFilename = `${userId}/handles/${handleId}.${ext}`;
                const destFilename = `${userId}/${peopleId}/profile.${ext}`;

                const { data: srcFile } = await supabase.storage
                    .from("contact-images")
                    .download(srcFilename);

                if (srcFile) {
                    const buffer = Buffer.from(await srcFile.arrayBuffer());
                    const contentType = ext === "png" ? "image/png" : "image/jpeg";

                    const { error: copyError } = await supabase.storage
                        .from("contact-images")
                        .upload(destFilename, buffer, { contentType, upsert: true });

                    if (!copyError) {
                        await supabase
                            .from("people")
                            .update({ custom_profile_image_url: buildPrivateMediaUrl("contact-images", destFilename) })
                            .eq("id", peopleId)
                            .eq("user_id", userId)
                            .is("custom_profile_image_url", null);
                    }
                    break;
                }
            }
        }
    }

    // Update last_touchpoint on the contact from the latest message
    const { data: latestMsg } = await supabase
        .from("people_imessages")
        .select("message_date")
        .eq("user_id", userId)
        .eq("handle_id", handleId)
        .eq("people_id", peopleId)
        .order("message_date", { ascending: false })
        .limit(1)
        .single();

    if (latestMsg) {
        await supabase
            .from("people")
            .update({ last_touchpoint: latestMsg.message_date })
            .eq("id", peopleId)
            .eq("user_id", userId)
            .or(`last_touchpoint.is.null,last_touchpoint.lt.${latestMsg.message_date}`);
    }

    return { success: true, linked: count, ...(create ? { contact_id: peopleId } : {}) };
}

export const PATCH = withUser(async (req, { supabase, user }) =>
    NextResponse.json(await linkHandleToContact(supabase, user.id, await readJsonObject(req), false))
);

export const POST = withUser(async (req, { supabase, user }) =>
    NextResponse.json(await linkHandleToContact(supabase, user.id, await readJsonObject(req), true))
);
