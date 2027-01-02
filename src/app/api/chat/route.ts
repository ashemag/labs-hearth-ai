import { NextResponse } from "next/server";
import { readJsonObject, withUser } from "@/server/api/route";
import { chatReply } from "@/server/chat/service";

export const POST = withUser(async (req, { supabase, user }) => {
  const { messages } = await readJsonObject(req);
  const reply = await chatReply({ supabase, userId: user.id }, messages, req.signal);
  return NextResponse.json({ reply });
});
