import { NextResponse } from "next/server";
import { adminUserWriteErrorResponse } from "../../../lib/admin/userEmailWrite";
import { auditUserEmailChange } from "../../../lib/audit";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import { decideSelfUserEmailWrite, isUserEmailError, maskUserEmail } from "../../../lib/auth/userEmail";
import { findUserById, setUserEmail } from "../../../lib/auth/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sessionUserId(session: Awaited<ReturnType<typeof getAuthSession>>) {
  const user = session && session.user;
  return user && user.userId ? String(user.userId).trim() : "";
}

function maskedSelfEmail(value: unknown) {
  const maskedEmail = maskUserEmail(value);
  return {
    hasEmail: !!maskedEmail,
    maskedEmail: maskedEmail,
  };
}

/** Session user only. Never returns the full address. */
export async function GET() {
  const session = await getAuthSession();
  const userId = sessionUserId(session);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const user = await findUserById(userId);
    return NextResponse.json(maskedSelfEmail(user && user.email));
  } catch {
    return NextResponse.json({ error: "Failed to load email" }, { status: 500 });
  }
}

/** Session user only. Never accepts a target user or recipient override. */
export async function PATCH(request: Request) {
  const session = await getAuthSession();
  const sessionUser = session && session.user;
  const userId = sessionUserId(session);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(function () {
    return null;
  });
  try {
    const dbUser = await findUserById(userId);
    if (!dbUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const actorUsername = String((sessionUser && sessionUser.username) || dbUser.username || "").trim() || dbUser.username;
    const nextEmail = decideSelfUserEmailWrite({
      sessionUserId: userId,
      forceDemo: !!(sessionUser && sessionUser.forceDemo),
      force_demo: !!dbUser.force_demo,
      username: actorUsername,
      email: body && typeof body === "object" && !Array.isArray(body) ? (body as { email?: unknown }).email : undefined,
      body: body,
    });
    await setUserEmail(userId, nextEmail);
    await auditUserEmailChange({
      request: request,
      tenantId: sessionUser && sessionUser.tenantId ? String(sessionUser.tenantId) : null,
      actorUserId: userId,
      actorUsername: actorUsername,
      targetUserId: userId,
      targetUsername: dbUser.username,
      beforeEmail: dbUser.email,
      afterEmail: nextEmail,
    });
    return NextResponse.json(maskedSelfEmail(nextEmail));
  } catch (e) {
    if (isUserEmailError(e)) return adminUserWriteErrorResponse(e, "Failed to save email");
    return NextResponse.json({ error: "Failed to save email" }, { status: 500 });
  }
}
