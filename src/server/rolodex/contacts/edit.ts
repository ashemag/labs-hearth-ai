import type { Contact } from "@/features/rolodex/types";
import { normalizeLocation } from "@/lib/location/normalize";
import { ApiError, badRequest, requiredString, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { nullableText, requiredRolodexId } from "../validation";

type ContactEdits = Partial<Pick<Contact,
    "name" | "hidden" | "custom_bio" | "website_url" | "custom_location" | "last_touchpoint"
>>;

export function parseContactUpdate(body: Record<string, unknown>) {
    const peopleId = requiredRolodexId(body.people_id, "people_id");
    const fields: ContactEdits = {};
    if (body.name !== undefined) fields.name = requiredString(body.name, "name");
    if (body.hidden !== undefined) {
        if (typeof body.hidden !== "boolean") badRequest("Invalid hidden value");
        fields.hidden = body.hidden;
    }
    if (body.custom_bio !== undefined) fields.custom_bio = nullableText(body.custom_bio, "custom_bio");
    if (body.website_url !== undefined) fields.website_url = nullableText(body.website_url, "website_url");
    if (body.custom_location !== undefined) {
        fields.custom_location = normalizeLocation(nullableText(body.custom_location, "custom_location"));
    }
    if (body.last_touchpoint !== undefined) {
        const value = nullableText(body.last_touchpoint, "last_touchpoint");
        if (value && !Number.isFinite(Date.parse(value))) badRequest("Invalid last_touchpoint");
        fields.last_touchpoint = value;
    }
    if (!Object.keys(fields).length) badRequest("No fields to update");
    return { peopleId, fields };
}

export async function updateContact(
    supabase: ServerSupabaseClient,
    userId: string,
    { peopleId, fields }: ReturnType<typeof parseContactUpdate>
) {
    let touchpointId: number | undefined;
    if (fields.last_touchpoint) {
        const { data, error } = await supabase
            .from("people_touchpoints")
            .insert({ user_id: userId, people_id: peopleId, created_at: fields.last_touchpoint })
            .select("id")
            .single();
        if (error?.code === "23503" || error?.code === "42501") throw new ApiError("Contact not found", 404);
        if (error) serverError("Failed to save touchpoint");
        touchpointId = data.id;
    }

    const { data, error } = await supabase
        .from("people")
        .update(fields)
        .eq("id", peopleId)
        .eq("user_id", userId)
        .select()
        .maybeSingle();

    if (error || !data) {
        if (touchpointId) {
            const { error: cleanupError } = await supabase
                .from("people_touchpoints")
                .delete()
                .eq("id", touchpointId)
                .eq("people_id", peopleId)
                .eq("user_id", userId);
            if (cleanupError) console.error("Could not roll back touchpoint", cleanupError.code);
        }
        if (error) serverError("Failed to update contact");
        throw new ApiError("Contact not found", 404);
    }
    return data;
}

export async function deleteContact(supabase: ServerSupabaseClient, userId: string, contactId: number) {
    const { error } = await supabase.from("people").delete().eq("id", contactId).eq("user_id", userId);
    if (error) serverError("Failed to delete contact");
}
