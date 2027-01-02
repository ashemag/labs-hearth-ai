const profileHost = /^(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x|twitter)\.com\//i;

export function extractXUsername(input: string): string | null {
    const value = input.trim();
    const isUrl = profileHost.test(value);
    const username = (isUrl ? value.replace(profileHost, "").split(/[/?#]/)[0] : value)
        .replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(username)) return null;
    if (isUrl && ["home", "explore", "search", "notifications", "messages", "settings", "i", "intent"].includes(username)) {
        return null;
    }
    return username;
}

/** A bare word in the contact form can be a name. Require a URL or @ for profile detection. */
export function isXProfileInput(input: string) {
    const value = input.trim();
    return value.startsWith("@") || profileHost.test(value);
}
