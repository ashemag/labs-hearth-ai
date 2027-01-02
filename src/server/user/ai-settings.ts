import { decrypt, encrypt } from "@/lib/crypto";
import { badRequest, serverError, type ServerSupabaseClient } from "@/server/api/route";

const allowedProviders = ["anthropic", "openai", "google", "mistral", "groq", "openrouter"] as const;

export async function getUserAiSettings(supabase: ServerSupabaseClient, userId: string) {
    const { data, error } = await supabase
        .from("user_ai_settings")
        .select("provider, api_key_encrypted, updated_at")
        .eq("user_id", userId)
        .single();

    if (error && error.code !== "PGRST116") {
        serverError("Failed to fetch AI settings");
    }

    if (!data) {
        return { provider: null, hasApiKey: false };
    }

    let maskedKey: string | null = null;
    if (data.api_key_encrypted) {
        try {
            const decrypted = decrypt(data.api_key_encrypted);
            maskedKey = "••••••••" + (decrypted.length > 4 ? decrypted.slice(-4) : "");
        } catch {
            maskedKey = null;
        }
    }

    return {
        provider: data.provider,
        hasApiKey: !!data.api_key_encrypted,
        maskedKey,
        updatedAt: data.updated_at,
    };
}

export async function saveUserAiSettings(
    supabase: ServerSupabaseClient,
    userId: string,
    input: Record<string, unknown>
) {
    const provider = input.provider;
    const apiKey = input.apiKey;

    if (typeof provider !== "string" || provider.trim().length === 0) {
        badRequest("Provider is required");
    }

    if (!allowedProviders.includes(provider as typeof allowedProviders[number])) {
        badRequest("Invalid provider");
    }

    if (apiKey === undefined) {
        // A provider-only save can acknowledge the current setting, but must never
        // route an existing key to another provider, even with concurrent saves.
        const { data, error } = await supabase
            .from("user_ai_settings")
            .select("provider")
            .eq("user_id", userId)
            .not("api_key_encrypted", "is", null)
            .maybeSingle();
        if (error) serverError("Failed to fetch AI settings");
        if (data?.provider !== provider) badRequest("Enter an API key for this provider.");
        return { success: true };
    }

    if (typeof apiKey !== "string" || !/^[!-~]{5,4096}$/.test(apiKey.trim())) {
        badRequest("Enter a valid API key without spaces.");
    }
    const { error } = await supabase
        .from("user_ai_settings")
        .upsert({
            user_id: userId,
            provider,
            api_key_encrypted: encrypt(apiKey.trim()),
            updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });

    if (error) {
        serverError("Failed to save AI settings");
    }

    return { success: true };
}

export async function deleteUserAiSettings(supabase: ServerSupabaseClient, userId: string) {
    const { error } = await supabase
        .from("user_ai_settings")
        .delete()
        .eq("user_id", userId);

    if (error) {
        serverError("Failed to delete AI settings");
    }

    return { success: true };
}
