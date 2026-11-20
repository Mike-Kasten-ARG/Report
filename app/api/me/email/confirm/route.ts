import { NextResponse } from "next/server";
import { adminUserWriteErrorResponse } from "../../../../lib/admin/userEmailWrite";
import { isForcedDemoUser } from "../../../../lib/demo/forceFlag";
import { confirmSelfEmailChange } from "../../../../lib/auth/selfEmailRateLimit";
import { sessionSidFromUnknown } from "../../../../lib/auth/sessionEpoch";
import { getAuthSession } from "../../../../lib/auth/sessionTenant";
import {
  isUserEmailError,
  maskUserEmail,
  SELF_EMAIL_CONFIRM_INVALID,
} from "../../../../lib/auth/userEmail";
import { notifyOldAddressOfEmailChange } from "../../../../lib/auth/userEmailChangeNotice";
import { findUserById } from "../../../../lib/auth/users";
import { isClientError } from "../../../../lib/http/clientError";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function sessionUserId(session: Awaited<ReturnType<typeof getAuthSession>>) {
  const user = session && session.user;
  return user && user.userId ? String(user.userId).trim() : "";
}

/** Session user only. Applies a pending new-address confirmation. */
export async function POST(request: Request) {
  const session = await getAuthSession();
  const sessionUser = session && session.user;
  const userId = sessionUserId(session);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(function () {
    return null;
  });
  const token =
    body && typeof body === "object" && !Array.isArray(body) ? String((body as { token?: unknown }).token || "").trim() : "";
  if (!token) {
    return NextResponse.json({ error: SELF_EMAIL_CONFIRM_INVALID }, { status: 401 });
  }
  try {
    const dbUser = await findUserById(userId);
    if (!dbUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (!dbUser.active) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const actorUsername =
      String((sessionUser && sessionUser.username) || dbUser.username || "").trim() || dbUser.username;
    if (
      isForcedDemoUser({
        forceDemo: sessionUser && sessionUser.forceDemo,
        force_demo: dbUser.force_demo,
        username: actorUsername,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const saved = await confirmSelfEmailChange({
      userId: userId,
      username: actorUsername,
      tenantId: sessionUser && sessionUser.tenantId ? String(sessionUser.tenantId) : null,
      token: token,
      keepSid: sessionSidFromUnknown(sessionUser && sessionUser.sid),
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }
    const after = await findUserById(userId);
    if (saved.changed) {
      await notifyOldAddressOfEmailChange({
        oldEmail: saved.beforeEmail,
        newEmail: after && after.email,
      });
    }
    const afterMasked = maskUserEmail(after && after.email);
    return NextResponse.json({
      hasEmail: !!afterMasked,
      maskedEmail: afterMasked,
      pending: false,
      notice: saved.changed ? "Email confirmed." : afterMasked ? "Email saved." : "Email cleared.",
    });
  } catch (e) {
    if (isUserEmailError(e)) return adminUserWriteErrorResponse(e, "Failed to save email");
    if (isClientError(e)) return adminUserWriteErrorResponse(e, "Failed to save email");
    return internalErrorResponse(e, "me/email/confirm");
  }
}
