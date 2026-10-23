import { NextResponse } from "next/server";
import { sendAskConversationToMe } from "../../../lib/askSendToMe/send";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    return await sendAskConversationToMe(request);
  } catch (e: unknown) {
    const message =
      e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Send failed";
    return NextResponse.json({ error: message.indexOf("TODO(backend)") === 0 ? "Send failed" : message }, { status: 500 });
  }
}
