import { NextResponse } from "next/server";
import { adminUserWriteErrorResponse } from "../../../lib/admin/userEmailWrite";
import { auditUserEmailChange } from "../../../lib/audit";
import { verifyPassword } from "../../../lib/auth/passwords";
import { selfEmailOriginAllowed } from "../../../lib/auth/selfEmailOrigin";
import {
  countRecentSelfEmailChanges,
  SELF_EMAIL_CHANGE_RATE_MAX,
  SELF_EMAIL_RATE_LIMITED,
} from "../../../lib/auth/selfEmailRateLimit";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import {
  currentPasswordFromBody,
  decideSelfUserEmailWrite,
  isUserEmailError,
  maskUserEmail,
  SELF_EMAIL_PASSWORD_INCORRECT,
  SELF_EMAIL_PASSWORD_REQUIRED,
  storedUserEmail,
} from "../../../lib/auth/userEmail";
import { notifyOldAddressOfEmailChange } from "../../../lib/auth/userEmailChangeNotice";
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
  if (!selfEmailOriginAllowed(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
    const password = currentPasswordFromBody(body);
    if (!password) {
      return NextResponse.json({ error: SELF_EMAIL_PASSWORD_REQUIRED }, { status: 401 });
    }
    const passwordOk = await verifyPassword(password, dbUser.password_hash);
    if (!passwordOk) {
      return NextResponse.json({ error: SELF_EMAIL_PASSWORD_INCORRECT }, { status: 401 });
    }
    const beforeEmail = storedUserEmail(dbUser.email);
    const changed = beforeEmail !== storedUserEmail(nextEmail);
    if (changed) {
      const recent = await countRecentSelfEmailChanges(userId);
      if (recent >= SELF_EMAIL_CHANGE_RATE_MAX) {
        return NextResponse.json({ error: SELF_EMAIL_RATE_LIMITED }, { status: 429 });
      }
    }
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
    if (changed) {
      await notifyOldAddressOfEmailChange({
        oldEmail: dbUser.email,
        newEmail: nextEmail,
      });
    }
    return NextResponse.json(maskedSelfEmail(nextEmail));
  } catch (e) {
    if (isUserEmailError(e)) return adminUserWriteErrorResponse(e, "Failed to save email");
    return NextResponse.json({ error: "Failed to save email" }, { status: 500 });
  }
}
