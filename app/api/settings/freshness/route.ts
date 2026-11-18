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
 *   stale, staleHours: 24, runningStaleHours: 3,
 *   thresholds: { lastSuccessHours: 24, runningHours: 3 },
 *   products: {
 *     bi: { id, label: "Ask Mike BI", licensed, configured, activated, status: fresh|stale|failed|partial|running|queued, summary, note },
 *     crm: { id, label: "Ask Mike CRM", licensed, configured, activated,
 *            status: fresh|stale|failed|partial|running|queued|not_licensed|not_configured, summary, note }
 *   },
 *   overallStatus is the worst of activated products only (licensed + configured).
 *   Unlicensed / unconfigured CRM does not fail Ask Mike BI or tenant overall.
 *   Fresh = last-success / load / max timestamp younger than 24h; calendar book-through alone is not Fresh.
 *   domains: [{ id, label, status, lastSuccess, asOf, tables: [{table, rows, delta}], note }],
 *   errors: [{ source, summary, status, detail }],
 *   recon: { summary, checks: [{ id, label, status: ok|watch|gap|missing|skipped, expected, landed, gapLabel, samples }] },
 *   dollarRecon: { summary, toleranceCents: 0, rows: [{ id, label, status: reconciled|diff|missing|skipped,
 *     erp, askMike, diff, erpLabel, askMikeLabel, diffLabel, erpSource, askMikeSource, note }] },
 *   sourceMode, sourceSummary, snapshotAt, snapshotNote, tenantLabel
 * }
 */
import { requireApiSessionTab } from "../../../lib/auth/sessionTenant";
import { tenantDisplayLabel } from "../../../lib/auth/tenantFilter";
import { loadImportHealthPage, toImportHealthUiPayload } from "../../../lib/importHealthLoad";
import { demoJson } from "../../../lib/demo/session";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const scoped = await requireApiSessionTab("settings");
  if (!scoped.ok) return scoped.response;

  try {
    const report = await loadImportHealthPage({
      companyTag: scoped.tenant.tenantCompanyTag,
      tenantId: scoped.tenant.tenantId,
    });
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
    return internalErrorResponse(e, "settings/freshness");
  }
}
