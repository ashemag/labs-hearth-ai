export function normalizeEmail(email: string) {
    return email.toLowerCase().trim();
}

/** Append addresses that are not in the list yet, keeping the existing order. */
export function addEmails(emails: string[], added: string[]) {
    return Array.from(new Set([...emails, ...added.map(normalizeEmail).filter(Boolean)]));
}
