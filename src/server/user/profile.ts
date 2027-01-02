import type { User } from "@supabase/supabase-js";
import type { CurrentUser } from "@/features/auth/current-user";
import { buildPrivateMediaUrl, normalizePrivateMediaUrl } from "@/lib/storage-urls";
import { ApiError, badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { isRolodexId } from "@/server/rolodex/validation";

const allowedAvatarTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const maxAvatarSize = 5 * 1024 * 1024;

export async function getUserProfile(supabase: ServerSupabaseClient, user: User) {
    const { data: profile, error } = await supabase
        .from("user_profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

    if (error) {
        console.error("Error fetching profile:", error);
        serverError("Failed to fetch profile");
    }

    const customAvatarUrl = normalizePrivateMediaUrl(profile?.avatar_url, "user-avatars");
    const { full_name, name, avatar_url, picture, default_list_id } = user.user_metadata ?? {};
    const currentUser: CurrentUser = {
        id: user.id,
        email: user.email || "",
        fullName: [full_name, name].find(value => typeof value === "string" && value) || null,
        avatarUrl: [avatar_url, picture].find(value => typeof value === "string" && value) || null,
        customAvatarUrl,
        defaultListId: isRolodexId(default_list_id) ? default_list_id : null,
    };

    return {
        user: currentUser,
        profile: profile ? { ...profile, avatar_url: customAvatarUrl } : null,
    };
}

export async function uploadUserAvatar(
    supabase: ServerSupabaseClient,
    userId: string,
    file: File | null
) {
    if (!file) {
        badRequest("No file provided");
    }

    if (!allowedAvatarTypes.includes(file.type)) {
        badRequest("Invalid file type. Please upload a JPEG, PNG, WebP, or GIF.");
    }

    if (file.size > maxAvatarSize) {
        badRequest("File too large. Maximum size is 5MB.");
    }

    const ext = file.name.split(".").pop() || "jpg";
    const filename = `${userId}/avatar.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabase.storage
        .from("user-avatars")
        .upload(filename, buffer, {
            contentType: file.type,
            upsert: true,
        });

    if (uploadError) {
        console.error("Error uploading file:", uploadError);
        serverError("Failed to upload image");
    }

    const avatarUrl = buildPrivateMediaUrl("user-avatars", filename);

    const { error: upsertError } = await supabase
        .from("user_profiles")
        .upsert({
            id: userId,
            avatar_url: avatarUrl,
            updated_at: new Date().toISOString(),
        }, {
            onConflict: "id",
        });

    if (upsertError) {
        console.error("Error updating profile:", upsertError);
        serverError("Failed to update profile");
    }

    return { avatarUrl };
}

export async function updateUserProfile(
    supabase: ServerSupabaseClient,
    userId: string,
    input: Record<string, unknown>
) {
    const updateData: Record<string, unknown> = {
        id: userId,
        updated_at: new Date().toISOString(),
    };

    if (input.display_name !== undefined) {
        updateData.display_name = input.display_name;
    }

    if (input.linked_emails !== undefined) {
        if (!Array.isArray(input.linked_emails)) {
            badRequest("linked_emails must be an array");
        }

        updateData.linked_emails = [...new Set(
            input.linked_emails
                .filter((email): email is string => typeof email === "string")
                .map((email) => email.toLowerCase().trim())
                .filter(Boolean)
        )];
    }

    const { error } = await supabase
        .from("user_profiles")
        .upsert(updateData, {
            onConflict: "id",
        });

    if (error) {
        console.error("Error updating profile:", error);
        serverError("Failed to update profile");
    }

    return { success: true };
}

/** Saves the one list the contacts page opens on, or null for Curated. */
export async function setDefaultList(supabase: ServerSupabaseClient, userId: string, listId: unknown) {
    if (listId !== null) {
        if (!isRolodexId(listId)) {
            badRequest("list_id must be a list ID or null");
        }

        const { data, error } = await supabase
            .from("rolodex_lists")
            .select("id")
            .eq("id", listId)
            .eq("user_id", userId)
            .maybeSingle();
        if (error) serverError("Failed to check list");
        if (!data) throw new ApiError("List not found", 404);
    }

    // Kept on the account, so it follows the person to every browser.
    const { error } = await supabase.auth.updateUser({ data: { default_list_id: listId } });
    if (error) {
        console.error("Error saving default list:", error);
        serverError("Failed to save default view");
    }

    return { success: true };
}
