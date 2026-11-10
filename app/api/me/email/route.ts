import { NextResponse } from "next/server";
import { adminUserWriteErrorResponse } from "../../../lib/admin/userEmailWrite";
import { selfEmailOriginAllowed } from "../../../lib/auth/selfEmailOrigin";
import {
  commitSelfEmailChange,
  hashClientIp,
  trustedClientIp,
  verifySelfEmailPassword,
} from "../../../lib/auth/selfEmailRateLimit";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import {
  currentPasswordFromBody,
  decideSelfUserEmailWrite,
  isUserEmailError,
  maskUserEmail,
  SELF_EMAIL_PASSWORD_REQUIRED,
  storedUserEmail,
} from "../../../lib/auth/userEmail";
import { notifyOldAddressOfEmailChange } from "../../../lib/auth/userEmailChangeNotice";
import { findUserById } from "../../../lib/auth/users";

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
    const verified = await verifySelfEmailPassword({
      userId: userId,
      username: actorUsername,
      password: password,
      passwordHash: dbUser.password_hash,
      ipHash: hashClientIp(trustedClientIp(request)),
    });
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }
    const committed = await commitSelfEmailChange({
      userId: userId,
      username: actorUsername,
      tenantId: sessionUser && sessionUser.tenantId ? String(sessionUser.tenantId) : null,
      beforeEmail: dbUser.email,
      nextEmail: nextEmail,
    });
    if (!committed.ok) {
      return NextResponse.json({ error: committed.error }, { status: committed.status });
    }
    const beforeEmail = storedUserEmail(dbUser.email);
    const changed = beforeEmail !== storedUserEmail(nextEmail);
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
