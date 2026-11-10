import { NextResponse } from "next/server";
import { askSessionScopeKey, selectAskHistory } from "../ask/history";
import { AUDIT_ACTIONS, writeAuditEvent } from "../audit";
import { getAuthSession, type SessionTenant } from "../auth/sessionTenant";
import { sessionIsMasterWithoutTenant } from "../auth/masterNoTenantApi";
import { findUserById } from "../auth/users";
import { maskUserEmail, storedUserEmail } from "../auth/userEmail";
import { scopedSalesmanFilterValue, UNRESTRICTED_SALESMAN_SCOPE } from "../auth/salesmanFilter";
import { mailerConfigured, sendBriefEmail } from "../briefing/mailer";
import { querySalesmanScope, requireApiTenantScope, type TenantScope } from "../tenant-scope";
import { assertSendToMeSurfaceAccess, sendToMeDemoBlocked, type SendToMeActor } from "./access";
import { composeSendToMeMail } from "./compose";
import { askSendHistoryCounts, noTenantMasterAskSendSelection } from "./historyPreview";
import { hashSendToMeEmail } from "./hash";
import { finalizeAskSendLog, reserveAskSendSlot } from "./store";
import {
  ASK_SEND_FORBIDDEN_KEYS,
  ASK_SEND_MAX_BYTES,
  ASK_SEND_MAX_TURNS,
  ASK_SEND_NO_EMAIL_HINT,
  ASK_SEND_SELECT_TENANT_HINT,
  ASK_SEND_SURFACES,
  type AskSendSurface,
} from "./types";

export const ASK_SEND_FAILED_CLIENT = "Send failed";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function askSendHasJsonContentType(request: Request): boolean {
  const raw = String(request.headers.get("content-type") || "").trim().toLowerCase();
  if (!raw) return false;
  const media = raw.split(";")[0].trim();
  return media === "application/json";
}

export function askSendOriginAllowed(request: Request): boolean {
  const raw = String(request.headers.get("origin") || "").trim();
  if (!raw) return true;
  try {
    return new URL(raw).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function sendFailed() {
  return NextResponse.json({ error: ASK_SEND_FAILED_CLIENT }, { status: 500 });
}

export function parseAskSendSurface(value: unknown): AskSendSurface | null {
  const text = String(value == null ? "" : value).trim().toLowerCase();
  for (let i = 0; i < ASK_SEND_SURFACES.length; i++) {
    if (ASK_SEND_SURFACES[i] === text) return ASK_SEND_SURFACES[i];
  }
  return null;
}

export function bodyHasForbiddenRecipientKey(body: unknown): boolean {
  const row = asRecord(body);
  if (!row) return false;
  for (let i = 0; i < ASK_SEND_FORBIDDEN_KEYS.length; i++) {
    if (Object.prototype.hasOwnProperty.call(row, ASK_SEND_FORBIDDEN_KEYS[i])) return true;
  }
  return false;
}

export function historyOverAskSendCap(history: unknown): boolean {
  if (!Array.isArray(history)) return false;
  if (history.length > ASK_SEND_MAX_TURNS) return true;
  try {
    return JSON.stringify(history).length > ASK_SEND_MAX_BYTES;
  } catch {
    return true;
  }
}

function tenantNameFromScope(scope?: TenantScope | null): string {
  if (!scope) return "Ask Mike";
  if (scope.mode === "combined") return "All";
  return String((scope.primary && scope.primary.name) || "").trim() || "Ask Mike";
}

function tenantIdFromScope(scope?: TenantScope | null, tenant?: SessionTenant | null): string | null {
  if (scope && scope.mode === "single" && scope.primary && scope.primary.id) return String(scope.primary.id);
  if (tenant && tenant.tenantId) return String(tenant.tenantId);
  return null;
}

function actorFromSession(user: any, tenant: SessionTenant | null): SendToMeActor {
  return {
    userId: user && user.userId,
    username: (user && user.username) || (tenant && tenant.username) || "",
    isMaster: !!(user && user.isMaster) || !!(tenant && tenant.isMaster),
    forceDemo: !!(user && user.forceDemo) || !!(tenant && tenant.forceDemo),
    force_demo: !!(user && (user.force_demo || user.forceDemo)),
    demoMode: !!(user && user.demoMode) || !!(tenant && tenant.demoMode),
    allowedTabs: tenant ? tenant.allowedTabs : user && user.allowedTabs,
    allowedProducts: tenant ? tenant.allowedProducts : user && user.allowedProducts,
    hasGlAccess: tenant ? tenant.hasGlAccess : user && user.hasGlAccess,
  };
}

function resendIdFromResult(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const id = (data as { id?: unknown }).id;
  const text = String(id == null ? "" : id).trim();
  return text || null;
}

export async function sendAskConversationToMe(request: Request) {
  const session = await getAuthSession();
  const sessionUser = session && session.user;
  const userId = sessionUser && sessionUser.userId ? String(sessionUser.userId).trim() : "";
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!askSendHasJsonContentType(request)) {
    return NextResponse.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }
  if (!askSendOriginAllowed(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(function () {
    return null;
  });
  if (!asRecord(body)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (bodyHasForbiddenRecipientKey(body)) {
    return NextResponse.json({ error: "Recipient cannot be supplied" }, { status: 400 });
  }

  const surface = parseAskSendSurface((body as { surface?: unknown }).surface);
  if (!surface) {
    return NextResponse.json({ error: "Invalid surface" }, { status: 400 });
  }

  const masterNoTenant = sessionIsMasterWithoutTenant(sessionUser);
  let scope: TenantScope | null = null;
  let tenant: SessionTenant | null = null;
  if (!masterNoTenant) {
    const gated = await requireApiTenantScope(request);
    if (!gated.ok) return gated.response;
    scope = gated.scope;
    tenant = gated.tenant;
  }

  const dbUser = await findUserById(userId);
  const actor = actorFromSession(sessionUser, tenant);
  if (dbUser && dbUser.force_demo) actor.force_demo = true;
  if (sendToMeDemoBlocked(actor) || sendToMeDemoBlocked(dbUser)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const allowed = await assertSendToMeSurfaceAccess({
    surface: surface,
    user: actor,
    tenant: tenant,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const recipient = storedUserEmail(dbUser && dbUser.email);
  if (!recipient) {
    return NextResponse.json({ error: ASK_SEND_NO_EMAIL_HINT }, { status: 409 });
  }

  const history = (body as { history?: unknown }).history;
  if (historyOverAskSendCap(history)) {
    return NextResponse.json({ error: "Conversation is too long to email" }, { status: 400 });
  }

  const salesmanScope = tenant
    ? tenant.salesmanScope
    : scope
      ? querySalesmanScope(scope)
      : UNRESTRICTED_SALESMAN_SCOPE;
  const salesman = scopedSalesmanFilterValue("all", salesmanScope);
  const sessionKey = askSessionScopeKey(scope, salesman);
  const selected = masterNoTenant
    ? noTenantMasterAskSendSelection(history)
    : selectAskHistory(history, {
        dataAnswer: false,
        scope: scope,
        salesman: salesman,
        sessionKey: sessionKey,
        limit: ASK_SEND_MAX_TURNS,
      });
  const counts = askSendHistoryCounts(selected);
  if (!counts.kept) {
    return NextResponse.json(
      { error: masterNoTenant ? ASK_SEND_SELECT_TENANT_HINT : "No matching conversation turns" },
      { status: 400 }
    );
  }

  const now = new Date();
  const emailHash = hashSendToMeEmail(recipient);
  const tenantId = tenantIdFromScope(scope, tenant);
  const turnCount = counts.kept;

  if (!mailerConfigured()) {
    return NextResponse.json({ error: "Email is not configured" }, { status: 503 });
  }

  let reserved: { ok: true; id: string } | { ok: false; reason: "rate_limited" };
  try {
    reserved = await reserveAskSendSlot({
      userId: userId,
      tenantId: tenantId,
      surface: surface,
      scopeKey: sessionKey,
      turnCount: turnCount,
      toEmailHash: emailHash,
      now: now,
    });
  } catch {
    return sendFailed();
  }
  if (!reserved.ok) {
    return NextResponse.json({ error: "Too many emails. Try again later." }, { status: 429 });
  }

  const composed = composeSendToMeMail({
    surface: surface,
    tenantName: tenantNameFromScope(scope),
    turns: selected.forModel,
    now: now,
  });

  try {
    const sent = await sendBriefEmail({
      to: [recipient],
      subject: composed.subject,
      html: composed.html,
      text: composed.text,
    });
    const resendId = resendIdFromResult(sent);
    const sentAt = now.toISOString();
    try {
      await finalizeAskSendLog({ id: reserved.id, status: "sent", resendId: resendId });
    } catch {
      // Email already left. Do not leak the finalize error.
    }
    try {
      await writeAuditEvent({
        request: request,
        tenantId: tenantId,
        actorUserId: userId,
        actorUsername: actor.username || null,
        action: AUDIT_ACTIONS.ASK_SEND_TO_ME,
        entityType: "ask_send",
        entityId: reserved.id,
        summary: "Emailed Ask Mike conversation",
        after: {
          surface: surface,
          turnCount: turnCount,
          maskedEmail: maskUserEmail(recipient),
          status: "sent",
        },
      });
    } catch {
      console.error("[ask-send-to-me] audit write failed after send", reserved.id);
    }
    return NextResponse.json({
      ok: true,
      maskedEmail: maskUserEmail(recipient),
      sentAt: sentAt,
      kept: counts.kept,
      dropped: counts.dropped,
    });
  } catch {
    try {
      await finalizeAskSendLog({ id: reserved.id, status: "failed" });
    } catch {
      // Keep the client error generic.
    }
    return sendFailed();
  }
}
