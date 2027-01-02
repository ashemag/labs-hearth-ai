import { randomUUID } from "node:crypto";
import { contactImageFormat, MAX_IMAGE_BYTES } from "@/lib/profile-image-import";
import { buildPrivateMediaUrl, extractStoragePath } from "@/lib/storage-urls";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { getOwnedContact } from "./read";

async function removeStoredImage(supabase: ServerSupabaseClient, path: string) {
    const { error } = await supabase.storage.from("contact-images").remove([path]);
    if (error) console.error("Could not remove unused contact photo");
}

async function replacePhoto(
    supabase: ServerSupabaseClient,
    userId: string,
    contactId: number,
    previousUrl: string | null,
    newPath: string | null
) {
    const url = newPath ? buildPrivateMediaUrl("contact-images", newPath) : null;
    const write = supabase.from("people")
        .update({ custom_profile_image_url: url })
        .eq("id", contactId)
        .eq("user_id", userId);
    // An upload can finish after a newer edit. Only replace the photo we read.
    const guarded = previousUrl === null
        ? write.is("custom_profile_image_url", null)
        : write.eq("custom_profile_image_url", previousUrl);
    const { data, error } = await guarded.select("id").maybeSingle();
    if (error || !data) {
        // A transport failure can leave the outcome uncertain. Do not delete a
        // file which may have been linked successfully.
        if (newPath && (!error || error.code)) await removeStoredImage(supabase, newPath);
        if (error) serverError("Failed to update contact");
        throw new ApiError("This photo changed. Refresh and try again.", 409);
    }

    const previousPath = extractStoragePath(previousUrl, "contact-images");
    const prefix = `${userId}/${contactId}/`;
    // Provider images can also be referenced by the X or LinkedIn profile.
    if (previousPath?.startsWith(prefix) && /^profile(?:-[a-f0-9-]+)?\.(?:jpe?g|png|webp|gif)$/i.test(previousPath.slice(prefix.length))) {
        await removeStoredImage(supabase, previousPath);
    }
    return url;
}

export async function uploadContactProfileImage(
    supabase: ServerSupabaseClient,
    userId: string,
    { contactId, file }: { contactId: number; file: File }
) {
    if (file.size > MAX_IMAGE_BYTES) badRequest("File too large. Maximum size is 5MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const format = contactImageFormat(bytes);
    if (!format || file.type !== format.type) badRequest("Invalid file type. Please upload a JPEG, PNG, WebP, or GIF.");

    const person = await getOwnedContact(supabase, userId, contactId);
    const path = `${userId}/${contactId}/profile-${randomUUID()}.${format.extension}`;
    const { error } = await supabase.storage.from("contact-images").upload(path, bytes, { contentType: format.type });
    if (error) serverError("Failed to upload image");
    return replacePhoto(supabase, userId, contactId, person.custom_profile_image_url, path);
}

export async function removeContactProfileImage(supabase: ServerSupabaseClient, userId: string, contactId: number) {
    const person = await getOwnedContact(supabase, userId, contactId);
    if (person.custom_profile_image_url) {
        await replacePhoto(supabase, userId, contactId, person.custom_profile_image_url, null);
    }
}
