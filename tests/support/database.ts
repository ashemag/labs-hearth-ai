import { createClient } from "@supabase/supabase-js";

// Exercise real PostgREST and Storage requests without a project or account.
export function database(...responses: Response[]) {
    const requests: Request[] = [];
    const client = createClient("https://supabase.invalid", "test-key", {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
            fetch: async (input, init) => {
                requests.push(new Request(input, init));
                return responses.shift() ?? Response.json({}, { status: 400 });
            },
        },
    });
    return { client, requests };
}

export const person = {
    id: 21, name: "Sam", created_at: "2026-01-02",
    custom_profile_image_url: null, custom_bio: null, custom_location: null, website_url: null,
};

// PostgREST uses a singular representation for PATCH ... .maybeSingle().
export const noUpdatedRow = () => Response.json({
    code: "PGRST116", details: "The result contains 0 rows",
}, { status: 406 });
