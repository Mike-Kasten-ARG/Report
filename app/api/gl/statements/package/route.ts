import { NextResponse } from "next/server";
import { AUDIT_ACTIONS, auditActorFromTenant, writeAuditEvent } from "../../../../lib/audit";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import { fileStamp, parseExportFormat } from "../../../../lib/export";
import { loadStatementPackage } from "../../../../lib/glStatementLoad";
import { statementPackageFilename, statementPackageReadiness } from "../../../../lib/glStatementPackage";
import { loadStatementPackageBudget } from "../../../../lib/glStatementPackageBudget";
import { parseBudgetPrefsQuery } from "../../../../lib/glBudget/prefs";
import { parseStatementPackageBudgetRefQuery } from "../../../../lib/glStatementPackageRefs";
import { buildStatementPackageXlsx } from "../../../../lib/glStatementPackageXlsx";
import { buildStatementPackagePdf } from "../../../../lib/glStatementPdf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const url = new URL(request.url);
    const format = parseExportFormat(request);
    const companyTag = scoped.companyTag || undefined;
    const budgetPrefs = parseBudgetPrefsQuery(url.searchParams, companyTag);
    const budgetRefs = parseStatementPackageBudgetRefQuery(url.searchParams, companyTag);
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
    const budget = await loadStatementPackageBudget({
      tenantId: scoped.tenant && scoped.tenant.tenantId,
      companyTag: scoped.companyTag,
      year: (pack.pl && pack.pl.asOf && pack.pl.asOf.year) || pack.year || 0,
      month: (pack.pl && pack.pl.asOf && pack.pl.asOf.period) || pack.month,
      budgetId: budgetPrefs.budgetId || budgetRefs.budgetId,
      refs: budgetRefs,
    });
    const generatedAt = fileStamp();
    const actor = auditActorFromTenant(scoped.tenant);
    if (format === "xlsx") {
      const xlsx = buildStatementPackageXlsx({
        pl: pack.pl,
        bs: pack.bs,
        cashFlow: pack.cashFlow!,
        budget: budget,
        tenantName: scoped.tenant && scoped.tenant.tenantName,
        companyTag: scoped.companyTag,
        generatedAt: generatedAt,
      });
      const filename = statementPackageFilename(ready.asOf, "xlsx");
      await writeAuditEvent({
        request: request,
        tenantId: actor.tenantId,
        actorUserId: actor.actorUserId,
        actorUsername: actor.actorUsername,
        action: AUDIT_ACTIONS.EXPORT_GL_STATEMENT_PACKAGE,
        entityType: "export",
        entityId: "statements-package",
        summary: "Downloaded GL statements Excel package (" + filename + ")",
        after: {
          filename: filename,
          format: "xlsx",
          period: ready.asOf.label,
          plLayout: pack.pl.layoutName,
          bsLayout: pack.bs.layoutName,
          hasBudget: budget.hasBudget,
          budgetId: budget.budgetId || null,
          budgetName: budget.budgetName || null,
          pageHint: "pl+bs+cf+budget",
        },
      });
      return new NextResponse(new Uint8Array(xlsx), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="' + filename + '"',
          "Cache-Control": "no-store",
        },
      });
    }
    const pdf = buildStatementPackagePdf({
      pl: pack.pl,
      bs: pack.bs,
      cashFlow: pack.cashFlow!,
      tenantName: scoped.tenant && scoped.tenant.tenantName,
      companyTag: scoped.companyTag,
      generatedAt: generatedAt,
      budgetComparison: budget,
    });
    const filename = statementPackageFilename(ready.asOf);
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
        hasBudget: budget.hasBudget,
        budgetId: budget.budgetId || null,
        budgetName: budget.budgetName || null,
        pageHint: "pl+bs+cf+budget",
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
      { error: err && err.message ? err.message : "Failed to build statements package" },
      { status: 500 }
    );
  }
}
