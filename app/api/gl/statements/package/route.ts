import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { fileStamp } from "../../../../lib/export";
import { loadStatementPackage } from "../../../../lib/glStatementLoad";
import { statementPackageFilename, statementPackageReadiness } from "../../../../lib/glStatementPackage";
import { buildStatementPackagePdf } from "../../../../lib/glStatementPdf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const pack = await loadStatementPackage({
      request: request,
      companyTag: scoped.companyTag,
      tenantId: scoped.tenant && scoped.tenant.tenantId,
    });
    const ready = statementPackageReadiness(pack);
    if (!ready.ok) {
      const status = ready.missing.indexOf("periods") >= 0 ? 404 : 409;
      return NextResponse.json({ error: ready.error, missing: ready.missing }, { status: status });
    }
    const generatedAt = fileStamp();
    const pdf = buildStatementPackagePdf({
      pl: pack.pl,
      bs: pack.bs,
      cashFlow: pack.cashFlow!,
      tenantName: scoped.tenant && scoped.tenant.tenantName,
      companyTag: scoped.companyTag,
      generatedAt: generatedAt,
    });
    const filename = statementPackageFilename(ready.asOf);
    const actor = auditActorFromTenant(scoped.tenant);
    await writeAuditEvent({
      request: request,
      tenantId: actor.tenantId,
      actorUserId: actor.actorUserId,
      actorUsername: actor.actorUsername,
      action: AUDIT_ACTIONS.EXPORT_GL_STATEMENT_PACKAGE,
      entityType: "export",
      entityId: "statements-package",
      summary: "Downloaded GL statements PDF package (" + filename + ")",
      after: {
        filename: filename,
        format: "pdf",
        period: ready.asOf.label,
        plLayout: pack.pl.layoutName,
        bsLayout: pack.bs.layoutName,
        pageHint: "pl+bs+cf",
      },
    });
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err && err.message ? err.message : "Failed to build statements PDF package" },
      { status: 500 }
    );
  }
}
