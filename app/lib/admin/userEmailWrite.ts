import { NextResponse } from "next/server";
import { getAuthSession } from "../auth/sessionTenant";
import { isUserEmailError } from "../auth/userEmail";

export function bodyHasEmail(body: Record<string, unknown> | null | undefined) {
  return !!(body && Object.prototype.hasOwnProperty.call(body, "email"));
}

export async function adminActorIsMaster(userId: string) {
  const session = await getAuthSession();
  const user = session && session.user;
  if (user && user.userId && String(user.userId) === String(userId)) {
    return !!user.isMaster;
  }
  return !!(user && user.isMaster);
}

export function adminUserWriteErrorResponse(e: unknown, fallback: string) {
  if (isUserEmailError(e)) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : fallback;
  return NextResponse.json({ error: message }, { status: 400 });
}
