import { createOAuthState } from "@/lib/oauth-state";
import { serverError, type ServerSupabaseClient } from "@/server/api/route";

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const scopes = [
    "https://www.googleapis.com/auth/calendar.readonly",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
].join(" ");

export function buildGoogleAuthUrl(
    userId: string,
    options: { loginHint?: string; redirectUri: string }
) {
    if (!googleClientId) {
        serverError("Google OAuth not configured");
    }

    const params = new URLSearchParams({
        client_id: googleClientId,
        redirect_uri: options.redirectUri,
        response_type: "code",
        scope: scopes,
        access_type: "offline",
        prompt: "consent",
        state: createOAuthState(userId, "google"),
    });

    if (options.loginHint) {
        params.set("login_hint", options.loginHint);
    }

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function listGoogleAccounts(supabase: ServerSupabaseClient, userId: string) {
    const { data: accounts, error } = await supabase
        .from("user_google_oauth")
        .select("id, google_email, google_name, last_sync_at, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

    if (error) {
        console.error("Error fetching accounts:", error);
        serverError("Failed to fetch Google accounts");
    }

    return accounts || [];
}

export async function disconnectGoogleAccount(
    supabase: ServerSupabaseClient,
    userId: string,
    accountId: number
) {
    await supabase
        .from("people_calendar_events")
        .delete()
        .eq("user_id", userId)
        .eq("google_oauth_id", accountId);

    const { error } = await supabase
        .from("user_google_oauth")
        .delete()
        .eq("id", accountId)
        .eq("user_id", userId);

    if (error) {
        console.error("Error deleting account:", error);
        serverError("Failed to delete Google account");
    }
}
