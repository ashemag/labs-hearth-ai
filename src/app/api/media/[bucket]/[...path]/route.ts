import { NextResponse } from "next/server";
import { withUser } from "@/server/api/route";

const ALLOWED_BUCKETS = new Set(["contact-images", "user-avatars"]);

function canAccessPath(userId: string, path: string) {
  const [ownerId] = path.split("/");
  return ownerId === userId;
}

export const GET = withUser<{ bucket: string; path: string[] }>(async (_req, { supabase, user }, { params }) => {
  const { bucket, path } = params;
  const storagePath = path.join("/");

  if (!bucket || !storagePath || !ALLOWED_BUCKETS.has(bucket)) {
    return NextResponse.json({ error: "Invalid media request" }, { status: 400 });
  }

  if (!canAccessPath(user.id, storagePath)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 60);

  if (error || !data?.signedUrl) {
    console.error("Failed to create signed media URL:", error);
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl, 302);
});
