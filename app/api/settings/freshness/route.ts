/**
 * GET /api/settings/freshness
 * Live Import health + reconciliation (read-only). Auth matches other /api/settings/*.
 * Returns ImportHealthUiPayload via toImportHealthUiPayload (no mock flag).
 *
 * JSON (demoJson overlays customer/salesman on recon.samples):
 * {
 *   overall, overallStatus: fresh|stale|failed|partial|running|queued,
 *   jobState: success|failed|running|queued|unknown,
 *   lastFail: { iso, source, summary } | null,
 *   stale, staleHours: 36, runningStaleHours: 3,
 *   thresholds: { lastSuccessHours: 36, runningHours: 3 },
 *   domains: [{ id, label, status, lastSuccess, asOf, tables: [{table, rows, delta}], note }],
 *   errors: [{ source, summary, status, detail }],
 *   recon: { summary, checks: [{ id, label, status: ok|watch|gap|missing|skipped, expected, landed, gapLabel, samples }] },
 *   sourceMode, sourceSummary, snapshotAt, snapshotNote, tenantLabel
 * }
 */
import { NextResponse } from "next/server";
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadImportHealthPage, toImportHealthUiPayload } from "../../../lib/importHealthLoad";
import { demoJson } from "../../../lib/demo/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const report = await loadImportHealthPage({ companyTag: scoped.tenant.tenantCompanyTag });
    return demoJson(
      toImportHealthUiPayload(
        report,
        tenantDisplayLabel({
          name: scoped.tenant.tenantName,
          companyTag: scoped.tenant.tenantCompanyTag,
        })
      )
    );
  } catch (e: unknown) {
    const message = e && (e as { message?: string }).message ? String((e as { message: string }).message) : "Failed to load import health";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
