import { NextResponse } from "next/server";
import { runMorningBrief } from "../../../lib/briefing/run";
import { requireApiSessionTenant } from "../../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS, writeAuditEvent } from "../../../lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

// TODO(auth): another dev owns permissions for briefing settings.

export async function POST(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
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
      summary: "Sent a test Morning Brief for " + (scoped.tenant.tenantName || scoped.tenant.tenantCompanyTag),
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
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
