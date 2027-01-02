import { NextResponse } from "next/server";
import { contactImageFormat, MAX_IMAGE_BYTES } from "@/lib/profile-image-import";
import { badRequest, serverError, withUser } from "@/server/api/route";
import { parseComplimentImage, requestComplimentImage } from "./compliment-image";

export const POST = withUser(async (request) => {
  const form = await request.formData().catch(() => badRequest("Invalid image upload"));
  const file = form.get("image");
  if (!(file instanceof File)) badRequest("Image is required");
  if (file.size > MAX_IMAGE_BYTES) badRequest("Image must be under 5MB");

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = contactImageFormat(bytes);
  if (!format || format.type !== file.type) badRequest("Invalid image type");
  if (!process.env.OPENAI_API_KEY) serverError("OpenAI not configured");

  try {
    const image = "data:" + format.type + ";base64," + bytes.toString("base64");
    const content = await requestComplimentImage(image, false, request.signal);
    return NextResponse.json(parseComplimentImage(content));
  } catch {
    serverError("Could not analyze image. You can still enter the quote manually.");
  }
});
