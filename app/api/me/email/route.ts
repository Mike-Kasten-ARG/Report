import { NextResponse } from "next/server";
import { adminUserWriteErrorResponse } from "../../../lib/admin/userEmailWrite";
import {
  hashClientIp,
  loadPendingSelfEmailMask,
  saveSelfEmailChange,
  trustedClientIp,
} from "../../../lib/auth/selfEmailRateLimit";
import { sessionSidFromUnknown } from "../../../lib/auth/sessionEpoch";
import { getAuthSession } from "../../../lib/auth/sessionTenant";
import {
  currentPasswordFromBody,
  decideSelfUserEmailWrite,
  isUserEmailError,
  maskUserEmail,
  SELF_EMAIL_CONFIRM_SENT,
  SELF_EMAIL_CONFIRM_UNAVAILABLE,
  SELF_EMAIL_PASSWORD_REQUIRED,
} from "../../../lib/auth/userEmail";
import { emailConfirmMailerReady, notifyNewAddressToConfirm } from "../../../lib/auth/userEmailConfirm";
import { notifyOldAddressOfEmailChange } from "../../../lib/auth/userEmailChangeNotice";
import { findUserById } from "../../../lib/auth/users";
import { isClientError } from "../../../lib/http/clientError";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sessionUserId(session: Awaited<ReturnType<typeof getAuthSession>>) {
  const user = session && session.user;
  return user && user.userId ? String(user.userId).trim() : "";
}

function maskedSelfEmail(value: unknown, pendingMaskedEmail?: string | null) {
  const maskedEmail = maskUserEmail(value);
  const pending = pendingMaskedEmail ? String(pendingMaskedEmail).trim() : "";
  const out: {
    hasEmail: boolean;
    maskedEmail: string | null;
    pending?: boolean;
    pendingMaskedEmail?: string | null;
    notice?: string;
  } = {
    hasEmail: !!maskedEmail,
    maskedEmail: maskedEmail,
  };
  if (pending) {
    out.pending = true;
    out.pendingMaskedEmail = pending;
  }
  return out;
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
    let pendingMasked: string | null = null;
    try {
      pendingMasked = await loadPendingSelfEmailMask(userId);
    } catch {
      pendingMasked = null;
    }
    return NextResponse.json(maskedSelfEmail(user && user.email, pendingMasked));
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
    const actorUsername =
      String((sessionUser && sessionUser.username) || dbUser.username || "").trim() || dbUser.username;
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
    if (!dbUser.active) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const saved = await saveSelfEmailChange({
      userId: userId,
      username: actorUsername,
      tenantId: sessionUser && sessionUser.tenantId ? String(sessionUser.tenantId) : null,
      password: password,
      passwordHash: dbUser.password_hash,
      active: dbUser.active,
      nextEmail: nextEmail,
      ipHash: hashClientIp(trustedClientIp(request)),
      keepSid: sessionSidFromUnknown(sessionUser && sessionUser.sid),
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    if (saved.pending) {
      if (!saved.confirmToken || !emailConfirmMailerReady()) {
        return NextResponse.json({ error: SELF_EMAIL_CONFIRM_UNAVAILABLE }, { status: 503 });
      }
      const mailed = await notifyNewAddressToConfirm({
        newEmail: nextEmail,
        token: saved.confirmToken,
      });
      if (!mailed.sent) {
        return NextResponse.json({ error: SELF_EMAIL_CONFIRM_UNAVAILABLE }, { status: 503 });
      }
      const pending = maskedSelfEmail(saved.beforeEmail, maskUserEmail(nextEmail));
      pending.notice = SELF_EMAIL_CONFIRM_SENT;
      return NextResponse.json(pending);
    }
    if (saved.changed) {
      await notifyOldAddressOfEmailChange({
        oldEmail: saved.beforeEmail,
        newEmail: nextEmail,
      });
    }
    return NextResponse.json(maskedSelfEmail(nextEmail));
  } catch (e) {
    if (isUserEmailError(e)) {
      return adminUserWriteErrorResponse(e, "Failed to save email");
    }
    if (isClientError(e)) {
      return adminUserWriteErrorResponse(e, "Failed to save email");
    }
    return internalErrorResponse(e, "me/email");
  }
}
