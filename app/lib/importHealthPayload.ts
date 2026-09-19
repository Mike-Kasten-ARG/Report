/**
 * Map the live import-health report onto ImportHealthUiPayload.
 * Never sets mock — the freshness client banner only appears when GET fails.
 */

import type { ImportHealthUiPayload } from "./importHealth/uiContract";
import { classifyBiProduct, classifyCrmProduct, type ImportHealthProducts } from "./importHealthProducts";

export type ImportHealthUiSource = {
  timezone: string;
  overall: ImportHealthUiPayload["overall"];
  overallStatus: ImportHealthUiPayload["overallStatus"];
  jobState: ImportHealthUiPayload["jobState"];
  lastFail: ImportHealthUiPayload["lastFail"];
  stale: boolean;
  staleHours: number;
  runningStaleHours: number;
  thresholds: ImportHealthUiPayload["thresholds"];
  products?: ImportHealthProducts;
  domains: ImportHealthUiPayload["domains"];
  errors: ImportHealthUiPayload["errors"];
  recon: ImportHealthUiPayload["recon"];
  dollarRecon?: ImportHealthUiPayload["dollarRecon"];
  sourceMode: ImportHealthUiPayload["sourceMode"];
  sourceSummary: string;
  snapshotAt: string | null;
  snapshotNote: string;
};

function dollarReconFromReport(report: ImportHealthUiSource): ImportHealthUiPayload["dollarRecon"] {
  if (report.dollarRecon && Array.isArray(report.dollarRecon.rows)) {
    return {
      summary: report.dollarRecon.summary || "",
      toleranceCents: report.dollarRecon.toleranceCents == null ? 0 : report.dollarRecon.toleranceCents,
      rows: report.dollarRecon.rows,
    };
  }
  return { summary: "", toleranceCents: 0, rows: [] };
}

function productsFromReport(report: ImportHealthUiSource): ImportHealthUiPayload["products"] {
  if (report.products && report.products.bi && report.products.crm) {
    return report.products;
  }
  return {
    bi: classifyBiProduct(report.overallStatus),
    crm: classifyCrmProduct({ licensed: false, configured: false }),
  };
}

export function toImportHealthUiPayload(report: ImportHealthUiSource, tenantLabel?: string): ImportHealthUiPayload {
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
    products: productsFromReport(report),
    domains: report.domains.map(function (domain) {
      return {
        id: domain.id,
        label: domain.label,
        status: domain.status,
        lastSuccess: domain.lastSuccess,
        asOf: domain.asOf,
        missing: domain.missing,
        note: domain.note,
        tables: domain.tables,
      };
    }),
    errors: report.errors,
    recon: report.recon,
    dollarRecon: dollarReconFromReport(report),
    sourceMode: report.sourceMode,
    sourceSummary: report.sourceSummary,
    snapshotAt: report.snapshotAt,
    snapshotNote: report.snapshotNote,
    tenantLabel: tenantLabel,
  };
}
