import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadImportHealthPage } from "../../../lib/importHealthLoad";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const report = await loadImportHealthPage({ companyTag: scoped.tenant.tenantCompanyTag });
    return demoJson({
      timezone: report.timezone,
      overall: report.overall,
      overallStatus: report.overallStatus,
      stale: report.stale,
      staleHours: report.staleHours,
      domains: report.domains,
      errors: report.errors,
      recon: report.recon,
      sourceMode: report.sourceMode,
      sourceSummary: report.sourceSummary,
      snapshotAt: report.snapshotAt,
      snapshotNote: report.snapshotNote,
      tenantLabel: tenantDisplayLabel({
        name: scoped.tenant.tenantName,
        companyTag: scoped.tenant.tenantCompanyTag,
      }),
    });
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load import health";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
