import { decrypt, encrypt, EncryptionConfigError } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { ApiError, badRequest, requiredString, serverError } from "@/server/api/route";

function tokenUnavailable(): never {
    throw new ApiError("X token storage is temporarily unavailable. Please try again later.", 503);
}

// Only withUser supplies the account ID. Browser roles cannot read or write this table.
function settings() {
    return createAdminClient().from("user_x_settings");
}

export async function getXSettings(userId: string) {
    const { data, error } = await settings().select("user_id").eq("user_id", userId).maybeSingle();
    if (error) serverError("Could not load X settings.");
    return { hasToken: !!data };
}

export async function saveXSettings(userId: string, value: unknown) {
    const token = requiredString(value, "Bearer Token");
    if (token.length > 4096 || !/^[!-~]+$/.test(token)) {
        badRequest("Paste the Bearer Token without spaces or an authorization prefix.");
    }

    // Bind the ciphertext to this account and purpose, even across other encrypted tables.
    let encrypted: string;
    try {
        encrypted = encrypt(token, `x-bearer:${userId}`);
    } catch (error) {
        if (error instanceof EncryptionConfigError) tokenUnavailable();
        throw error;
    }
    const { error } = await settings().upsert({ user_id: userId, bearer_token_encrypted: encrypted });
    if (error) serverError("Could not save your X token.");
    return { hasToken: true };
}

export async function deleteXSettings(userId: string) {
    const { error } = await settings().delete().eq("user_id", userId);
    if (error) serverError("Could not remove your X token.");
    return { hasToken: false };
}

export async function requireXToken(userId: string) {
    const { data, error } = await settings()
        .select("bearer_token_encrypted")
        .eq("user_id", userId)
        .maybeSingle();

    if (error) serverError("Could not load X settings.");
    if (!data) throw new ApiError("Add your Bearer Token in Settings → X API to use X lookups.", 428);

    try {
        return decrypt(data.bearer_token_encrypted, `x-bearer:${userId}`);
    } catch (error) {
        if (error instanceof EncryptionConfigError) tokenUnavailable();
        throw new ApiError("Could not read your token. Replace it in Settings → X API.", 422);
    }
}
