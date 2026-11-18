import { NextResponse } from "next/server";
import { runMorningBrief } from "../../../lib/briefing/run";
import { requireApiSessionTab, restrictedSalesmanResponse } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";
import { tenantUiLabel } from "../../../lib/auth/tenantFilter";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTab("briefing");
    if (!scoped.ok) return scoped.response;
    const denied = restrictedSalesmanResponse(scoped.tenant);
    if (denied) return denied;
    const result = await runMorningBrief({
      request: request,
      tenantId: scoped.tenant.tenantId,
      companyTag: scoped.tenant.tenantCompanyTag,
      force: true,
      isTest: true,
    });
    if (!result.sent) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Test brief was not sent",
          skipped: result.skipped || null,
        },
        { status: 400 }
      );
    }
    await writeAuditEvent({
      request: request,
      tenantId: scoped.tenant.tenantId,
      actorUserId: scoped.tenant.userId,
      actorUsername: scoped.tenant.username,
      action: AUDIT_ACTIONS.BRIEFING_TEST_SEND,
      entityType: "briefing_settings",
      entityId: scoped.tenant.tenantId,
      summary:
        "Sent a test Morning Brief for " +
        tenantUiLabel({
          name: scoped.tenant.tenantName,
          companyTag: scoped.tenant.tenantCompanyTag,
        }),
      after: {
        subject: result && result.subject ? result.subject : null,
        recipients: result && result.recipients ? result.recipients : null,
      },
    });
    return NextResponse.json({ ok: true, result: result });
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "Test brief failed";
    if (msg === "Select a tenant") {
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }
    return internalErrorResponse(e, "briefing/test");
  }
}
