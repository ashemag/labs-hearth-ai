import { ApiError, serverError, type ServerSupabaseClient } from "@/server/api/route";
import { linkUnmatchedEvents } from "./linking";
import { syncGoogleCalendarAccount } from "./sync";

// Called in the background after an email is added. Match cached events
// immediately, then repeat after syncing each account to include new events.
export async function matchCalendarEventsForEmail(
    supabase: ServerSupabaseClient,
    userId: string,
    peopleId: number,
    info: { id: number; value: string }
) {
    // A user may remove or replace a mistyped email while sync is running.
    // Background work never recreates the deleted contact information.
    async function match() {
        const { data, error } = await supabase.from("people_contact_info")
            .select("id")
            .eq("id", info.id)
            .eq("user_id", userId)
            .eq("people_id", peopleId)
            .eq("type", "email")
            .eq("value", info.value)
            .maybeSingle();
        if (error) serverError("Could not verify contact email");
        if (!data) return false;
        await linkUnmatchedEvents(supabase, userId, { peopleId, attendeeEmail: info.value });
        return true;
    }
    if (!await match()) return;
    const { data: accounts, error } = await supabase.from("user_google_oauth").select("id").eq("user_id", userId);
    if (error) serverError("Could not fetch calendar accounts");
    if (!accounts.length) return;

    for (const { id: accountId } of accounts) {
        const sync = () => syncGoogleCalendarAccount(supabase, userId, { accountId });
        try {
            await sync().catch((error) => {
                // Sync clears an expired cursor before returning 409.
                if (error instanceof ApiError && error.status === 409) return sync();
                throw error;
            });
        } catch {
            console.warn("Calendar sync unavailable while matching a contact email");
        }
    }
    await match();
}
