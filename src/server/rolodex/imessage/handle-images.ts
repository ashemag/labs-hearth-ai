import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";
import { buildPrivateMediaUrl } from "@/lib/storage-urls";

// POST - Upload Apple contact images for iMessage handles (called from Electron after sync)
export const POST = withUser(async (req, { supabase, user }) => {
    try {
        const { images } = await req.json() as { images: Record<string, string> };

        if (!images || typeof images !== "object") {
            return NextResponse.json({ error: "images object is required" }, { status: 400 });
        }

        let uploaded = 0;

        for (const [handleId, dataUri] of Object.entries(images)) {
            if (!dataUri) continue;

            const match = dataUri.match(/^data:([^;]+);base64,(.+)$/);
            if (!match) continue;

            const mimeType = match[1];
            const base64Data = match[2];
            const ext = mimeType.split("/")[1] === "png" ? "png" : "jpg";
            const buffer = Buffer.from(base64Data, "base64");

            if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) continue;

            const filename = `${user.id}/handles/${handleId}.${ext}`;

            const { error: uploadError } = await supabase.storage
                .from("contact-images")
                .upload(filename, buffer, {
                    contentType: mimeType,
                    upsert: true,
                });

            if (uploadError) {
                console.error(`[Handle Images] Upload error for ${handleId}:`, uploadError);
            } else {
                uploaded++;
            }
        }

        console.log(`[Handle Images] Uploaded ${uploaded} handle images for user ${user.id}`);
        return NextResponse.json({ success: true, uploaded });
    } catch (error) {
        console.error("[Handle Images] Error:", error);
        return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
}, { allowBearer: true });

// GET - Get image URLs for a list of handle_ids
export const GET = withUser(async (req, { supabase, user }) => {
    const handleIds = req.nextUrl.searchParams.get("handles")?.split(",") || [];
    if (handleIds.length === 0) {
        return NextResponse.json({ images: {} });
    }

    const images: Record<string, string> = {};

    // List all files once
    const { data: allFiles } = await supabase.storage
        .from("contact-images")
        .list(`${user.id}/handles`, { limit: 1000 });
    const fileSet = new Set((allFiles || []).map(f => f.name));

    for (const handleId of handleIds) {
        for (const ext of ["jpg", "png"]) {
            const fileName = `${handleId}.${ext}`;
            if (fileSet.has(fileName)) {
                images[handleId] = buildPrivateMediaUrl("contact-images", `${user.id}/handles/${fileName}`);
                break;
            }
        }
    }

    return NextResponse.json({ images });
});
