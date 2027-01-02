import { normalizePhone, normalizeEmail, parseHandle } from "./handles";
import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";

// GET - Get last sync timestamp for incremental syncing
export const GET = withUser(async (_req, { supabase, user }) => {
    // Get the maximum imessage_id (ROWID) from this user's synced messages
    // Since imessage_id is TEXT, we need to fetch and find max in JS
    const { data, error } = await supabase
        .from("people_imessages")
        .select("imessage_id")
        .eq("user_id", user.id)
        .not("imessage_id", "is", null);

    if (error) {
        return NextResponse.json({ error: "Failed to fetch last sync" }, { status: 500 });
    }

    // Find the maximum imessage_id (as integer)
    let maxId: number | null = null;
    if (data && data.length > 0) {
        maxId = Math.max(...data.map(d => parseInt(d.imessage_id) || 0));
    }

    return NextResponse.json({
        lastMessageId: maxId
    });
}, { allowBearer: true });

interface MessageData {
    message_id: number;
    text: string;
    is_from_me: boolean;
    date: string;
}

interface ContactMessages {
    handle_id: string;
    contact_name: string | null;
    service: string;
    messages: MessageData[];
    last_message_date: string;
}

interface SyncRequest {
    messages: ContactMessages[];
}

// Fuzzy match score for names (returns 0-1, higher is better)
function fuzzyNameMatch(name1: string | null, name2: string): number {
    if (!name1) return 0;
    
    const n1 = name1.toLowerCase().trim();
    const n2 = name2.toLowerCase().trim();
    
    if (!n1 || !n2) return 0;
    // Exact match
    if (n1 === n2) return 1;
    
    // One contains the other
    if (n1.includes(n2) || n2.includes(n1)) return 0.8;
    
    // Check if first/last names match
    const parts1 = n1.split(/\s+/);
    const parts2 = n2.split(/\s+/);
    
    let matchingParts = 0;
    for (const p1 of parts1) {
        for (const p2 of parts2) {
            if (p1 === p2 && p1.length > 1) matchingParts++;
        }
    }
    
    if (matchingParts > 0) {
        return 0.5 + (0.3 * matchingParts / Math.max(parts1.length, parts2.length));
    }
    
    return 0;
}

// POST - Sync iMessages to contacts
export const POST = withUser(async (req, { supabase, user }) => {
    try {
        const body: SyncRequest = await req.json();
        const { messages } = body;

        if (!messages || !Array.isArray(messages)) {
            return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
        }

        // Get all contacts for this user with their phone/email identifiers
        const { data: contacts, error: contactsError } = await supabase
            .from("people")
            .select(`
                id,
                name,
                people_contact_info (
                    type,
                    value
                )
            `)
            .eq("user_id", user.id);

        if (contactsError) {
            return NextResponse.json({ error: "Failed to sync messages" }, { status: 500 });
        }

        // Build lookup maps for phone and email
        const phoneToContact = new Map<string, number | null>();
        const emailToContact = new Map<string, number | null>();
        const contactsList = contacts || [];

        for (const contact of contactsList) {
            const contactInfo = contact.people_contact_info || [];
            for (const info of contactInfo) {
                const phone = info.type === "phone";
                const key = phone ? normalizePhone(info.value) : normalizeEmail(info.value);
                if (!key) continue;
                const lookup = phone ? phoneToContact : emailToContact;
                const previous = lookup.get(key);
                // Shared phone numbers and addresses need a manual choice.
                lookup.set(key, previous === undefined || previous === contact.id ? contact.id : null);
            }
        }

        let syncedCount = 0;
        let totalMessages = 0;
        const matchedContactIds = new Set<number>();

        // Process each conversation
        for (const conversation of messages) {
            const { handle_id, contact_name, messages: convMessages, last_message_date } = conversation;

            if (!handle_id || !convMessages || convMessages.length === 0) continue;

            // Parse the handle to get phone/email
            const { type, value } = parseHandle(handle_id);

            // Try to match to a contact by phone/email first
            const lookup = type === "phone" ? phoneToContact : emailToContact;
            let contactId = lookup.get(value);

            // A tie cannot safely identify which person should receive these messages.
            if (contactId === undefined && contact_name && value) {
                let bestScore = 0;
                for (const contact of contactsList) {
                    const score = fuzzyNameMatch(contact_name, contact.name);
                    if (score < 0.5 || score < bestScore) continue;
                    contactId = score > bestScore ? contact.id : undefined;
                    bestScore = score;
                }
                if (contactId) {
                    const { error } = await supabase.from("people_contact_info").insert({
                        user_id: user.id,
                        people_id: contactId,
                        type,
                        value: type === "phone" ? handle_id.replace(/[^+\d]/g, "") : value,
                    });
                    if (!error) lookup.set(value, contactId);
                }
            }

            const messagesToInsert = convMessages.map(msg => ({
                user_id: user.id,
                people_id: contactId || null,
                handle_id: handle_id,
                contact_name: contact_name,
                message_text: msg.text || '',
                is_from_me: msg.is_from_me,
                message_date: msg.date,
                imessage_id: String(msg.message_id),
            }));

            // Insert or update messages
            let insertedCount = 0;
            for (const msg of messagesToInsert) {
                const { error: insertError } = await supabase
                    .from("people_imessages")
                    .insert(msg);
                
                if (insertError) {
                    // If duplicate (23505), update existing message with new contact info
                    if (insertError.code === '23505') {
                        // Update existing message with contact_name, people_id, and message_text
                        // A partial sync must not erase a manual link or the previous name.
                        const updateData: Record<string, unknown> = {};
                        if (msg.contact_name) updateData.contact_name = msg.contact_name;
                        if (msg.people_id) updateData.people_id = msg.people_id;
                        // Only update message_text if we have actual text
                        if (msg.message_text && msg.message_text.trim()) {
                            updateData.message_text = msg.message_text;
                        }
                        
                        if (!Object.keys(updateData).length) continue;
                        const { error: updateError } = await supabase
                            .from("people_imessages")
                            .update(updateData)
                            .eq("user_id", msg.user_id)
                            .eq("handle_id", msg.handle_id)
                            .eq("imessage_id", msg.imessage_id);
                        
                        if (updateError) {
                            return NextResponse.json({ error: "Failed to update message" }, { status: 500 });
                        }
                    } else {
                        return NextResponse.json({ error: "Failed to insert message" }, { status: 500 });
                    }
                } else {
                    insertedCount++;
                }
            }

            totalMessages += insertedCount;

            if (contactId) {
                matchedContactIds.add(contactId);
                if (Number.isFinite(Date.parse(last_message_date))) {
                    const date = new Date(last_message_date).toISOString();
                    await supabase.from("people")
                        .update({ last_touchpoint: date })
                        .eq("id", contactId)
                        .eq("user_id", user.id)
                        .or(`last_touchpoint.is.null,last_touchpoint.lt.${date}`);
                }
                syncedCount++;
            }
        }

        return NextResponse.json({
            success: true,
            synced: syncedCount,
            matched: matchedContactIds.size,
            totalMessages,
        });

    } catch {
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}, { allowBearer: true });

// PATCH - Backfill people_contact_info from already-synced iMessages
// Re-runs matching for contacts that have iMessages but no contact_info entry
export const PATCH = withUser(async (_req, { supabase, user }) => {
    try {
        // Get all distinct handle_ids that are matched to a contact (people_id not null)
        const { data: matchedHandles, error: handlesError } = await supabase
            .from("people_imessages")
            .select("handle_id, people_id")
            .eq("user_id", user.id)
            .not("people_id", "is", null)
            .not("handle_id", "is", null);

        if (handlesError) {
            return NextResponse.json({ error: "Failed to backfill contact info" }, { status: 500 });
        }

        // Deduplicate by handle_id
        const handleMap = new Map<string, number>();
        for (const row of matchedHandles || []) {
            if (row.handle_id && row.people_id) {
                handleMap.set(row.handle_id, row.people_id);
            }
        }

        // Get existing contact_info entries
        const { data: existingInfo, error: lookupError } = await supabase
            .from("people_contact_info")
            .select("people_id, type, value")
            .eq("user_id", user.id);

        if (lookupError) return NextResponse.json({ error: "Failed to check contact info" }, { status: 500 });
        const existingSet = new Set(
            (existingInfo || []).map(i => `${i.people_id}:${i.type}:${i.value}`)
        );

        let backfilled = 0;

        for (const [handleId, peopleId] of handleMap) {
            const { type, value } = parseHandle(handleId);
            const storedValue = type === 'phone' ? handleId.replace(/[^+\d]/g, '') : value;
            const key = `${peopleId}:${type}:${storedValue}`;

            if (!existingSet.has(key)) {
                const { error: insertError } = await supabase
                    .from("people_contact_info")
                    .insert({
                        user_id: user.id,
                        people_id: peopleId,
                        type,
                        value: storedValue,
                    });

                if (!insertError) {
                    backfilled++;
                    existingSet.add(key);
                } else if (insertError.code !== '23505') {
                    return NextResponse.json({ error: "Failed to backfill contact info" }, { status: 500 });
                }
            }
        }

        return NextResponse.json({ success: true, backfilled });
    } catch {
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}, { allowBearer: true });
