import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { demoJson } from "../../../lib/demo/session";
import { loadImportHealth } from "../../../lib/importHealth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const report = await loadImportHealth({ companyTag: scoped.tenant.tenantCompanyTag });
    return demoJson({
      timezone: report.timezone,
      checkedAt: report.checkedAt,
      staleHours: report.staleHours,
      runningStaleMinutes: report.runningStaleMinutes,
      overall: report.overall,
      overallStatus: report.overall.health,
      jobs: report.jobs,
      domains: report.domains,
      errors: report.errors,
      sourceMode: report.sourceMode,
      sourceSummary: report.sourceSummary,
      tenantLabel: tenantDisplayLabel({
        name: scoped.tenant.tenantName,
        companyTag: scoped.tenant.tenantCompanyTag,
      }),
    });
  } catch (e: unknown) {
    const message =
      e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load import pipeline health";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
