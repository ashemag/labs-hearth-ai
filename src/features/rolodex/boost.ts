import type { Contact, StandaloneCompliment } from "./types";

export function buildBoostFeed(contacts: Contact[], standalone: StandaloneCompliment[]) {
    const linked = contacts.flatMap((contact) => contact.compliments.map((compliment) => ({
        ...compliment,
        sourceName: contact.name,
        contactId: contact.id,
        profileImage: contact.custom_profile_image_url || contact.x_profile?.profile_image_url
            || contact.linkedin_profile?.profile_image_url || null,
    })));
    const unlinked = standalone.map((compliment) => ({
        ...compliment,
        sourceName: compliment.source_name,
        contactId: null,
        profileImage: null,
    }));
    return [...linked, ...unlinked].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
