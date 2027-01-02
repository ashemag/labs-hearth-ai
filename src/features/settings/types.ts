export interface SettingsContact {
    id: number;
    name: string;
    custom_profile_image_url: string | null;
    x_profile: { profile_image_url: string | null; username: string } | null;
    linkedin_profile: { profile_image_url: string | null } | null;
    last_touchpoint: string | null;
}

export interface UnmatchedHandle {
    handle_id: string;
    contact_name: string | null;
    message_count: number;
}

export interface PreviewMessage {
    message_text: string;
    is_from_me: boolean;
    message_date: string;
}

export interface GoogleAccount {
    id: number;
    google_email: string;
    last_sync_at: string | null;
    connection_status?: "connected" | "needs_reconnect";
    status_message?: string;
}

export interface CalendarWatch {
    id: number;
    google_oauth_id: number;
    expiration: string;
}

export interface UnmatchedAttendee {
    attendee_email: string;
    attendee_name: string | null;
    event_count: number;
}

export interface MatchSuggestion extends UnmatchedAttendee {
    action: "match" | "create" | "skip" | "me";
    matched_contact_id?: number;
    matched_contact_name?: string;
    confidence: "high" | "medium" | "low";
    reason: string;
    suggested_name?: string;
}

export interface SlackWorkspace {
    team_id: string;
    team_name: string | null;
    created_at: string;
    connection_status: "connected" | "needs_reauthorization";
    missing_scopes: string[];
}
