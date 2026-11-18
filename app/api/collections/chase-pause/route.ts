import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import { isChasePauseWriteError, parseChasePauseBody } from "../../../lib/collections/chasePause";
import {
  chasePauseDbSetupError,
  listChasePauses,
  resolveChasePause,
  upsertChasePause,
} from "../../../lib/collections/chasePauseStore";
import { collectionsSetupHttpStatus } from "../../../lib/collections/dbAccess";
import { requireCollectionsTenant } from "../../../lib/collections/letterAuth";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";

function queryText(searchParams: URLSearchParams, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) {
    const value = String(searchParams.get(keys[i]) || "").trim();
    if (value) return value;
  }
  return "";
}

/**
 * GET /api/collections/chase-pause
 * With customerId and/or invoiceId: resolved pauseChase (explicit OR open PTP).
 * Without: list of pause rows for the tenant.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const customerId = queryText(searchParams, ["customerId", "customer_id"]) || null;
    const invoiceId = queryText(searchParams, ["invoiceId", "invoice_id", "invoiceNum", "invoice_num"]) || null;
    if (customerId || invoiceId) {
      const status = await resolveChasePause({
        tenantId: scoped.tenant.tenantId,
        customerId: customerId,
        invoiceId: invoiceId,
      });
      return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
    }
    const pauses = await listChasePauses({
      tenantId: scoped.tenant.tenantId,
      pausedOnly: true,
    });
    return NextResponse.json({ pauses: pauses }, { headers: { "Cache-Control": "no-store" } });
  } catch (e: any) {
    const message = chasePauseDbSetupError(e);
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/chase-pause');
  }
}

/** POST { customerId?, invoiceId?, paused, reason? } — mark chase paused/resumed. */
export async function POST(request: Request) {
  try {
    const scoped = await requireCollectionsTenant(request);
    if (!scoped.ok) return scoped.response;
    const body = await request.json().catch(function () {
      return {};
    });
    const parsed = parseChasePauseBody(body);
    if (isChasePauseWriteError(parsed)) {
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
    }
    const saved = await upsertChasePause({
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.companyTag,
      customerId: parsed.customerId,
      invoiceId: parsed.invoiceId,
      paused: parsed.paused,
      reason: parsed.reason,
      pausedBy: scoped.username || scoped.userId,
      pausedByUserId: scoped.userId,
    });
    const status = await resolveChasePause({
      tenantId: scoped.tenant.tenantId,
      customerId: parsed.customerId,
      invoiceId: parsed.invoiceId,
    });
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: parsed.paused ? AUDIT_ACTIONS.COLLECTIONS_CHASE_PAUSE : AUDIT_ACTIONS.COLLECTIONS_CHASE_RESUME,
      entityType: "collections-chase-pause",
      entityId: saved.id,
      summary:
        (parsed.paused ? "Paused chase" : "Resumed chase") +
        (parsed.customerId ? " for customer " + parsed.customerId : "") +
        (parsed.invoiceId ? " invoice " + parsed.invoiceId : ""),
      after: {
        pauseChase: status.pauseChase,
        paused: saved.paused,
        openPtp: status.openPtp,
        reason: saved.reason,
        customerId: parsed.customerId,
        invoiceId: parsed.invoiceId,
      },
    });
    return NextResponse.json({
      ok: true,
      pause: saved,
      pauseChase: status.pauseChase,
      paused: status.paused,
      openPtp: status.openPtp,
      reason: status.reason,
    });
  } catch (e: any) {
    const message = chasePauseDbSetupError(e);
    if (collectionsSetupHttpStatus(message) === 503) {
      return NextResponse.json({ ok: false, error: message }, { status: 503 });
    }
    if (collectionsSetupHttpStatus(message) === 400 || collectionsSetupHttpStatus(message) === 404) {
      return NextResponse.json({ ok: false, error: message }, { status: collectionsSetupHttpStatus(message) });
    }
    return internalErrorResponse(e, 'collections/chase-pause');
  }
}
