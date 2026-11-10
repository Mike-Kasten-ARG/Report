import { NextResponse } from "next/server";
import { ASK_SEND_FAILED_CLIENT, sendAskConversationToMe } from "../../../lib/askSendToMe/send";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    return await sendAskConversationToMe(request);
  } catch {
    return NextResponse.json({ error: ASK_SEND_FAILED_CLIENT }, { status: 500 });
  }
}
