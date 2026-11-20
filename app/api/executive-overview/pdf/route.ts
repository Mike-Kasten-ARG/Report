import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../lib/audit";
import {
  briefingInternalSecretMissingResponse,
  internalBriefActorFromSession,
  requireApiSessionTenant,
} from "../../../lib/auth/sessionTenant";
import { composeMorningBrief } from "../../../lib/briefing/compose";
import { getBriefingSettings } from "../../../lib/briefing/settings";
import { buildBriefPdf } from "../../../lib/export/briefPdf";
import { fileStamp } from "../../../lib/export/tableExport";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiSessionTenant();
    if (!scoped.ok) return scoped.response;
    const missingSecret = briefingInternalSecretMissingResponse();
    if (missingSecret) return missingSecret;
    const tenant = scoped.tenant;
    const settings = await getBriefingSettings(tenant.tenantId);
    const url = new URL(request.url);
    url.searchParams.delete("format");
    const search = url.searchParams.toString();
    const composed = await composeMorningBrief({
      request: request,
      selectedScorecardIds: settings.selectedScorecardIds,
      companyTag: tenant.tenantCompanyTag,
      search: search ? "?" + search : "",
      salesmanActor: internalBriefActorFromSession(tenant),
    });
    const buffer = buildBriefPdf(composed);
    const filename = "morning-brief-" + fileStamp() + ".pdf";
    const actor = auditActorFromTenant(tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_BRIEF_PDF,
      entityType: "export",
      entityId: "morning-brief",
      summary: "Downloaded Morning Brief PDF (" + filename + ")",
      after: {
        filename: filename,
        format: "pdf",
        asOf: composed.asOf,
        scorecardCount: composed.sections.length,
      },
    });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e: any) {
    return internalErrorResponse(e, "executive-overview/pdf");
  }
}
