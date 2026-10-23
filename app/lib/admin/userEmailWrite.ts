import { NextResponse } from "next/server";
import { getAuthSession } from "../auth/sessionTenant";
import { isUserEmailError } from "../auth/userEmail";

export function bodyHasEmail(body: Record<string, unknown> | null | undefined) {
  return !!(body && Object.prototype.hasOwnProperty.call(body, "email"));
}

/** Session is Master. Ask Mike Admin email writes stay Master-only. */
export async function adminActorIsMaster() {
  const session = await getAuthSession();
  return !!(session && session.user && session.user.isMaster);
}

export function adminUserWriteErrorResponse(e: unknown, fallback: string) {
  if (isUserEmailError(e)) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : fallback;
  return NextResponse.json({ error: message }, { status: 400 });
}
