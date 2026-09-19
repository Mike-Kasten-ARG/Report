/**
 * Workspace Import health page loader: freshness + counts + recon + snapshot deltas.
 * Stays off Ask Mike BI P0 load/format/predict.
 */

import { isCrmDatabaseConfigured } from "./crm/db";
import {
  countsChanged,
  loadImportHealth,
  loadPublicSchema,
  previousCountsFromSnapshot,
  shouldWriteSnapshot,
  snapshotPayloadFromDomains,
  type ImportHealthQueryFn,
  type ImportHealthReport,
} from "./importHealth";
import { loadImportRecon, type ReconReport } from "./importRecon";
import { loadImportDollarRecon, type DollarReconReport } from "./importDollarRecon";
import { loadLatestImportHealthSnapshot, saveImportHealthSnapshot } from "./importHealthStore";

export { toImportHealthUiPayload } from "./importHealthPayload";

export type ImportHealthPageReport = ImportHealthReport & {
  recon: ReconReport;
  dollarRecon: DollarReconReport;
  tenantLabel?: string;
};


async function crmQueryFn(): Promise<ImportHealthQueryFn | null> {
  if (!isCrmDatabaseConfigured()) return null;
  try {
    const crm = await import("./crm/db");
    const sql = crm.getCrmSql() as { query?: (q: string, p?: unknown[]) => Promise<unknown> } & ((
      q: string,
      p?: unknown[]
    ) => Promise<unknown>);
    return async function (text: string, params?: unknown[]) {
      return typeof sql.query === "function" ? sql.query(text, params || []) : sql(text, params || []);
    };
  } catch {
    return null;
  }
}

function tableCountsFromDomains(domains: ImportHealthReport["domains"]): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < domains.length; i++) {
    for (let t = 0; t < domains[i].tables.length; t++) {
      const row = domains[i].tables[t];
      if (row.rows == null) continue;
      out[row.table] = row.rows;
    }
  }
  return out;
}

async function resolveCrmLicensed(opts: { crmLicensed?: boolean; tenantId?: string }): Promise<boolean> {
  if (opts.crmLicensed != null) return !!opts.crmLicensed;
  const tenantId = String(opts.tenantId || "").trim();
  if (!tenantId) return false;
  try {
    const store = await import("./auth/productAccessStore");
    const flags = await store.loadTenantProductFlags(tenantId);
    return !!flags.crm;
  } catch {
    return false;
  }
}

export async function loadImportHealthPage(opts: {
  companyTag: string;
  tenantId?: string;
  query?: ImportHealthQueryFn;
  crmQuery?: ImportHealthQueryFn | null;
  crmLicensed?: boolean;
  now?: Date;
  persist?: boolean;
}): Promise<ImportHealthPageReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const persist = opts.persist !== false && !opts.query;
  let previousCounts: Record<string, number> | null = null;
  let previousCapturedAt: string | null = null;
  let snapshotNote = "";

  if (persist) {
    try {
      const latest = await loadLatestImportHealthSnapshot(companyTag);
      if (latest) {
        previousCounts = previousCountsFromSnapshot(latest.payload);
        previousCapturedAt = latest.capturedAt;
      }
    } catch {
      snapshotNote = "Prior snapshot could not be read. Row deltas are skipped this pass.";
    }
  } else if (!opts.query) {
    snapshotNote = "Snapshot table is not used in this probe.";
  }

  const crmLicensed = await resolveCrmLicensed(opts);
  const liveCrmQuery = opts.crmQuery !== undefined ? opts.crmQuery : persist ? await crmQueryFn() : null;
  const crmQuery = crmLicensed ? liveCrmQuery : null;
  const crmConfigured = crmLicensed && (crmQuery != null || isCrmDatabaseConfigured());
  const schema = await loadPublicSchema(opts.query);
  let crmSchema = null;
  if (crmQuery) {
    try {
      crmSchema = await loadPublicSchema(crmQuery);
    } catch {
      crmSchema = null;
    }
  }

  const [recon, dollarRecon] = await Promise.all([
    loadImportRecon({
      companyTag: companyTag,
      query: opts.query,
      schema: schema,
      crmQuery: crmQuery,
      crmSchema: crmSchema,
    }),
    loadImportDollarRecon({
      companyTag: companyTag,
      query: opts.query,
      schema: schema,
    }),
  ]);

  const report = await loadImportHealth({
    companyTag: companyTag,
    query: opts.query,
    crmQuery: crmQuery,
    crmLicensed: crmLicensed,
    crmConfigured: crmConfigured,
    now: opts.now,
    previousCounts: previousCounts,
    reconPartialIds: recon.partialDomainIds,
  });

  if (persist) {
    try {
      const nextCounts = tableCountsFromDomains(report.domains);
      if (
        shouldWriteSnapshot({
          previousCapturedAt: previousCapturedAt,
          now: opts.now,
          countsChanged: countsChanged(previousCounts, nextCounts),
        })
      ) {
        const saved = await saveImportHealthSnapshot({
          companyTag: companyTag,
          payload: Object.assign({}, snapshotPayloadFromDomains(report.domains), {
            dollarRecon: {
              summary: dollarRecon.summary,
              toleranceCents: dollarRecon.toleranceCents,
              rows: dollarRecon.rows,
            },
          }),
        });
        report.snapshotAt = saved ? saved.capturedAt : previousCapturedAt;
      } else {
        report.snapshotAt = previousCapturedAt;
      }
    } catch {
      snapshotNote = snapshotNote || "Could not store a new snapshot. Counts still reflect the live extract.";
    }
  }

  if (!report.snapshotNote) {
    report.snapshotNote = snapshotNote
      ? snapshotNote
      : previousCounts
        ? "Row deltas are versus the last stored snapshot for this tenant."
        : "No prior snapshot yet — refresh later to see row deltas.";
  }

  return {
    timezone: report.timezone,
    overall: report.overall,
    overallStatus: report.overallStatus,
    jobState: report.jobState,
    lastFail: report.lastFail,
    stale: report.stale,
    staleHours: report.staleHours,
    runningStaleHours: report.runningStaleHours,
    thresholds: report.thresholds,
    sourceMode: report.sourceMode,
    sourceSummary: report.sourceSummary,
    products: report.products,
    domains: report.domains,
    errors: report.errors,
    snapshotAt: report.snapshotAt,
    snapshotNote: report.snapshotNote,
    freshness: report.freshness,
    recon: recon,
    dollarRecon: dollarRecon,
  };
}
