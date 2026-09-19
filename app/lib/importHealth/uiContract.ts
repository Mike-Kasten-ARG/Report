/**
 * Import health UI contract for GET /api/settings/freshness.
 * Client-only types + mock fallback if GET /api/settings/freshness fails.
 * Live loader is loadImportHealthPage → toImportHealthUiPayload (never mock: true).
 * No SQL. No NTE_* ALTER. Demo Mode overlays customer/salesman on samples.
 */

export const IMPORT_HEALTH_API_PATH = "/api/settings/freshness";

export type ImportHealthUiStatus = "fresh" | "stale" | "failed" | "partial" | "running" | "queued";
export type ImportHealthUiProductState = ImportHealthUiStatus | "not_licensed" | "not_configured";
export type ImportHealthUiJobState = "success" | "failed" | "running" | "queued" | "unknown";
export type ImportHealthUiReconStatus = "ok" | "watch" | "gap" | "missing" | "skipped";

export type ImportHealthUiProduct = {
  id: "bi" | "crm";
  label: string;
  licensed: boolean;
  configured: boolean;
  activated: boolean;
  status: ImportHealthUiProductState;
  summary: string;
  note: string;
};

export type ImportHealthUiProducts = {
  bi: ImportHealthUiProduct;
  crm: ImportHealthUiProduct;
};

export type ImportHealthUiStamp = {
  iso: string | null;
  kind: "watermark" | "load" | "as-of";
  source: string;
  nyLabel: string;
  relative: string;
};

export type ImportHealthUiTable = {
  table: string;
  present: boolean;
  rows: number | null;
  delta: number | null;
  error: string | null;
};

export type ImportHealthUiDomain = {
  id: string;
  label: string;
  status: ImportHealthUiStatus;
  lastSuccess: ImportHealthUiStamp | null;
  asOf: ImportHealthUiStamp | null;
  missing: boolean;
  note: string;
  tables: ImportHealthUiTable[];
};

export type ImportHealthUiError = {
  source: string;
  summary: string;
  status: string;
  detail: string;
};

export type ImportHealthUiReconSample = {
  key: string;
  customer?: string;
  salesman?: string;
};

export type ImportHealthUiReconCheck = {
  id: string;
  label: string;
  domainId: string;
  status: ImportHealthUiReconStatus;
  expected: string;
  landed: string;
  gapCount: number | null;
  gapLabel: string;
  note: string;
  samples: ImportHealthUiReconSample[];
};

export type ImportHealthUiPayload = {
  timezone: string;
  overall: ImportHealthUiStamp | null;
  overallStatus: ImportHealthUiStatus;
  jobState: ImportHealthUiJobState;
  lastFail: { iso: string | null; source: string; summary: string } | null;
  stale: boolean;
  staleHours: number;
  runningStaleHours: number;
  thresholds: { lastSuccessHours: number; runningHours: number };
  products: ImportHealthUiProducts;
  domains: ImportHealthUiDomain[];
  errors: ImportHealthUiError[];
  recon: { summary: string; checks: ImportHealthUiReconCheck[]; partialDomainIds?: string[] };
  sourceMode: "watermark" | "load-column" | "as-of-fallback" | "empty";
  sourceSummary: string;
  snapshotAt: string | null;
  snapshotNote: string;
  tenantLabel?: string;
  error?: string;
  mock?: boolean;
};

function stamp(iso: string, kind: ImportHealthUiStamp["kind"], source: string, nyLabel: string, relative: string): ImportHealthUiStamp {
  return { iso: iso, kind: kind, source: source, nyLabel: nyLabel, relative: relative };
}

/** Temporary sample payload so coaches can review the page before the live extract API lands. */
export const IMPORT_HEALTH_UI_MOCK: ImportHealthUiPayload = {
  timezone: "America/New_York",
  overall: stamp(
    "2026-09-19T10:12:00.000Z",
    "load",
    "MAX(public.\"nte_invoice_h\".\"loaded_at\")",
    "Sat, Sep 19, 2026, 6:12 AM EDT",
    "4 hours ago"
  ),
  overallStatus: "fresh",
  jobState: "success",
  lastFail: null,
  stale: false,
  staleHours: 36,
  runningStaleHours: 3,
  thresholds: { lastSuccessHours: 36, runningHours: 3 },
  products: {
    bi: {
      id: "bi",
      label: "Ask Mike BI",
      licensed: true,
      configured: true,
      activated: true,
      status: "fresh",
      summary: "Healthy",
      note: "Ask Mike BI Inform extracts look healthy for this tenant.",
    },
    crm: {
      id: "crm",
      label: "Ask Mike CRM",
      licensed: false,
      configured: false,
      activated: false,
      status: "not_licensed",
      summary: "Not licensed",
      note: "Ask Mike CRM is not licensed for this tenant. Empty CRM INFORM / nte_customer does not fail Ask Mike BI or tenant overall.",
    },
  },
  domains: [
    {
      id: "invoices",
      label: "Invoices",
      status: "fresh",
      lastSuccess: stamp("2026-09-19T10:12:00.000Z", "load", "nte_invoice_h.loaded_at", "Sat, Sep 19, 2026, 6:12 AM EDT", "4 hours ago"),
      asOf: stamp("2026-09-18", "as-of", "nte_invoice_h.inv_date", "as of Thu, Sep 18, 2026", "1 day ago"),
      missing: false,
      note: "Sample invoice extract for UI review.",
      tables: [
        { table: "nte_invoice_h", present: true, rows: 12481, delta: 32, error: null },
        { table: "nte_invoice_d", present: true, rows: 48102, delta: 110, error: null },
      ],
    },
    {
      id: "inventory",
      label: "Inventory",
      status: "partial",
      lastSuccess: stamp("2026-09-19T10:10:00.000Z", "load", "nte_inventory_value.loaded_at", "Sat, Sep 19, 2026, 6:10 AM EDT", "4 hours ago"),
      asOf: null,
      missing: false,
      note: "Sample: status sibling missing so coaches can see Partial.",
      tables: [
        { table: "nte_inventory_value", present: true, rows: 9021, delta: 0, error: null },
        { table: "nte_inventory_status", present: false, rows: null, delta: null, error: null },
      ],
    },
  ],
  errors: [],
  recon: {
    summary: "Sample reconciliation — one watch item so the table is not empty.",
    checks: [
      {
        id: "expected-tables",
        label: "Expected Inform tables present",
        domainId: "invoices",
        status: "ok",
        expected: "13 extract tables",
        landed: "12 found",
        gapCount: 0,
        gapLabel: "All expected tables found",
        note: "Sample coverage check.",
        samples: [],
      },
      {
        id: "invoice-header-lines",
        label: "Invoice headers vs lines",
        domainId: "invoices",
        status: "watch",
        expected: "12,481 distinct invoice_num",
        landed: "12,476 distinct INVOICE#",
        gapCount: 5,
        gapLabel: "5 left keys not on the right table",
        note: "Sample mismatch for UI review.",
        samples: [{ key: "10021", customer: "Alder Electric", salesman: "Avery Walsh" }],
      },
    ],
    partialDomainIds: ["inventory"],
  },
  sourceMode: "load-column",
  sourceSummary: "Sample load columns for UI review. Live extract stamps replace this when GET /api/settings/freshness succeeds.",
  snapshotAt: null,
  snapshotNote: "Sample payload — no prior snapshot.",
  tenantLabel: "Mike's Supply House",
  mock: true,
};

export function isImportHealthUiPayload(value: unknown): value is ImportHealthUiPayload {
  if (!value || typeof value !== "object") return false;
  const row = value as ImportHealthUiPayload;
  return Array.isArray(row.domains) && typeof row.sourceSummary === "string";
}
