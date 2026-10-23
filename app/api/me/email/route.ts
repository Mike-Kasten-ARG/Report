import { NextResponse } from "next/server";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import { maskUserEmail } from "../../../lib/auth/userEmail";
import { findUserById } from "../../../lib/auth/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Session user only. Never returns the full address. */
export async function GET() {
  const session = await getAuthSession();
  const userId = session && session.user && session.user.userId ? String(session.user.userId).trim() : "";
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const user = await findUserById(userId);
    const maskedEmail = maskUserEmail(user && user.email);
    return NextResponse.json({
      hasEmail: !!maskedEmail,
      maskedEmail: maskedEmail,
    });
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load email";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
