/**
 * Workspace Import health: classify Inform NTE / CRM Inform extracts as
 * fresh, stale, failed, or partial. Read-only against warehouse tables.
 * Deltas live on app-owned import_health_snapshots — never ALTER nte_*.
 */

import { logMaskedSetupError, maskedLogHint } from "./auth/setupHttpCopy";
import {
  FRESHNESS_DOMAINS,
  FRESHNESS_STALE_HOURS,
  isoStamp,
  isFreshClock,
  isWatermarkTableName,
  listWatermarkTables,
  loadDataFreshness,
  pickNamedColumn,
  pickTenantColumn,
  pickWatermarkStampColumn,
  quoteIdent,
  quoteRelation,
  type FreshnessDomainRow,
  type FreshnessQueryFn,
  type FreshnessReport,
  type SchemaColumn,
} from "./dataFreshness";
import {
  JOB_ERROR_CANDIDATES,
  JOB_FAILED_AT_CANDIDATES,
  JOB_FINISHED_CANDIDATES,
  JOB_NAME_CANDIDATES,
  JOB_QUEUED_CANDIDATES,
  JOB_STARTED_CANDIDATES,
  JOB_STATUS_CANDIDATES,
  LAST_SUCCESS_STALE_HOURS,
  RUNNING_STALE_HOURS,
  applyJobOverlay,
  classifyLifecycleStatus,
  inferJobStateFromExtract,
  inferLifecycleFromRow,
  isJobRunningStale,
  jobOverlayFor,
  matchJobToDomain,
  preferJobState,
  type DomainJobOverlay,
  type ImportHealthJobState,
  type ImportHealthLastFail,
} from "./importHealthJobs";
import {
  activatedProductStatuses,
  classifyBiProduct,
  classifyCrmProduct,
  domainHasPresentTables,
  isCrmInformDomainId,
  type ImportHealthProducts,
} from "./importHealthProducts";
import { NO_RECEIPT_DATA_NOTE, receiptFeedCoveragePartial } from "./receiptFeed";

export type { ImportHealthProduct, ImportHealthProductState, ImportHealthProducts } from "./importHealthProducts";
export {
  classifyBiProduct,
  classifyCrmProduct,
  isCrmInformDomainId,
  summarizeProduct,
} from "./importHealthProducts";

export type ImportHealthQueryFn = FreshnessQueryFn;

/** Last-success older than this is stale (same overnight window as Data freshness). */
export { FRESHNESS_STALE_HOURS, LAST_SUCCESS_STALE_HOURS, RUNNING_STALE_HOURS };
export type { ImportHealthJobState, ImportHealthLastFail };

export type ImportHealthStatus = "fresh" | "stale" | "failed" | "partial" | "running" | "queued";

export type ImportHealthTableCount = {
  table: string;
  present: boolean;
  rows: number | null;
  delta: number | null;
  error: string | null;
};

export type ImportHealthDomain = {
  id: string;
  label: string;
  status: ImportHealthStatus;
  lastSuccess: FreshnessDomainRow["stamp"];
  asOf: FreshnessDomainRow["asOf"];
  missing: boolean;
  note: string;
  tables: ImportHealthTableCount[];
  rowTotal: number | null;
  rowDelta: number | null;
};

export type ImportHealthError = {
  source: string;
  summary: string;
  status: string;
  detail: string;
};

export const IMPORT_HEALTH_COUNT_PUBLIC = "Could not count rows for this table.";
export const IMPORT_HEALTH_PROBE_PUBLIC = "Could not read CRM Inform tables.";

const IMPORT_HEALTH_HINT_CLASS =
  /^(missing_relation|missing_column|permission_denied|timeout|connection|setup_error)(?::[A-Za-z_][A-Za-z0-9_]*)?$/;

/** Class only — never the relation/table/column identifier. */
export function importHealthHintClass(raw: string): string {
  const text = String(raw || "").trim();
  const match = IMPORT_HEALTH_HINT_CLASS.exec(text);
  return match ? match[1] : "";
}

/** Class-only hint or generic copy. Never return driver/SQL text or table names. */
export function publicImportHealthDetail(raw: unknown, fallback = IMPORT_HEALTH_COUNT_PUBLIC): string {
  const message =
    raw && typeof raw === "object" && "message" in raw
      ? String((raw as { message?: unknown }).message || "")
      : String(raw == null ? "" : raw);
  const text = message.trim();
  const fromText = importHealthHintClass(text);
  if (fromText) return fromText;
  const hint = maskedLogHint(raw && typeof raw === "object" ? raw : new Error(text));
  const fromHint = importHealthHintClass(hint);
  if (fromHint) return fromHint;
  return fallback;
}


export type PublicSchema = {
  tableNames: string[];
  columns: SchemaColumn[];
  byTable: Record<string, SchemaColumn[]>;
};

export type ImportHealthReport = {
  timezone: string;
  overall: FreshnessReport["overall"];
  overallStatus: ImportHealthStatus;
  stale: boolean;
  staleHours: number;
  runningStaleHours: number;
  jobState: ImportHealthJobState;
  lastFail: ImportHealthLastFail | null;
  thresholds: { lastSuccessHours: number; runningHours: number };
  sourceMode: FreshnessReport["sourceMode"];
  sourceSummary: string;
  products: ImportHealthProducts;
  domains: ImportHealthDomain[];
  errors: ImportHealthError[];
  snapshotAt: string | null;
  snapshotNote: string;
  freshness: FreshnessReport;
};

export type HealthTableDef = {
  domainId: string;
  table: string;
  required: boolean;
};

export const HEALTH_TABLES: HealthTableDef[] = [
  { domainId: "invoices", table: "nte_invoice_h", required: true },
  { domainId: "invoices", table: "nte_invoice_d", required: true },
  { domainId: "ar", table: "nte_accounting_open_ar", required: true },
  { domainId: "ap", table: "nte_accounting_open_ap", required: true },
  { domainId: "inventory", table: "nte_inventory_value", required: true },
  { domainId: "inventory", table: "nte_inventory_status", required: true },
  { domainId: "open-orders", table: "nte_so_h", required: true },
  { domainId: "open-orders", table: "nte_so_d", required: true },
  { domainId: "purchasing", table: "nte_po_h", required: true },
  { domainId: "purchasing", table: "nte_po_d", required: true },
  // Required per tenant: other tenants can have ~241k rows while this companyTag is 0.
  { domainId: "purchasing", table: "nte_po_receipts", required: true },
  { domainId: "quotes", table: "nte_quotes_h", required: true },
  { domainId: "quotes", table: "nte_quotes_d", required: true },
  { domainId: "gl", table: "nte_glb", required: true },
];

export const CRM_HEALTH_TABLES: HealthTableDef[] = [
  { domainId: "crm-inform", table: "nte_customer", required: true },
  { domainId: "crm-inform", table: "nte_contacts", required: true },
];

export const CRM_INFORM_DOMAIN = {
  id: "crm-inform",
  label: "CRM Inform",
};


function asRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) return raw as Record<string, unknown>[];
  if (raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown[] }).rows)) {
    return (raw as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

async function runSql(text: string, params?: unknown[]) {
  const db = await import("./db");
  const sql = db.getSql() as { query?: (q: string, p?: unknown[]) => Promise<unknown> } & ((
    q: string,
    p?: unknown[]
  ) => Promise<unknown>);
  const result = typeof sql.query === "function" ? await sql.query(text, params || []) : await sql(text, params || []);
  return asRows(result);
}

export async function execHealthQuery(
  query: ImportHealthQueryFn | undefined,
  text: string,
  params?: unknown[]
) {
  if (query) return asRows(await query(text, params || []));
  return runSql(text, params);
}

function colNames(cols: SchemaColumn[]) {
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) out.push(cols[i].name);
  return out;
}

export function findSchemaTable(byTable: Record<string, SchemaColumn[]>, wanted: string) {
  if (byTable[wanted]) return wanted;
  const want = wanted.toLowerCase();
  const names = Object.keys(byTable);
  for (let i = 0; i < names.length; i++) {
    if (names[i].toLowerCase() === want) return names[i];
  }
  return null;
}

export function tablesByName(columns: SchemaColumn[]): Record<string, SchemaColumn[]> {
  const map: Record<string, SchemaColumn[]> = {};
  for (let i = 0; i < columns.length; i++) {
    const table = columns[i].table;
    if (!map[table]) map[table] = [];
    map[table].push(columns[i]);
  }
  return map;
}

export async function loadPublicSchema(query?: ImportHealthQueryFn): Promise<PublicSchema> {
  const [tableRows, columnRows] = await Promise.all([
    execHealthQuery(
      query,
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
    ),
    execHealthQuery(
      query,
      "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'"
    ),
  ]);
  const tableNames: string[] = [];
  for (let i = 0; i < tableRows.length; i++) {
    const name = String(tableRows[i].table_name || "").trim();
    if (name) tableNames.push(name);
  }
  const columns: SchemaColumn[] = [];
  for (let i = 0; i < columnRows.length; i++) {
    const table = String(columnRows[i].table_name || "").trim();
    const name = String(columnRows[i].column_name || "").trim();
    if (!table || !name) continue;
    columns.push({
      table: table,
      name: name,
      dataType: String(columnRows[i].data_type || ""),
    });
  }
  return { tableNames: tableNames, columns: columns, byTable: tablesByName(columns) };
}

function tenantPred(alias: string, tenantCol: string | null, companyTag: string, paramIndex: number) {
  if (!tenantCol || !companyTag) return { sql: "", params: [] as string[] };
  return {
    sql: " WHERE TRIM(" + alias + "." + quoteIdent(tenantCol) + "::text) = $" + paramIndex,
    params: [companyTag],
  };
}

export async function countTableRows(opts: {
  query?: ImportHealthQueryFn;
  table: string;
  tenantCol: string | null;
  companyTag: string;
}): Promise<{ rows: number | null; error: string | null }> {
  const filt = tenantPred("t", opts.tenantCol, opts.companyTag, 1);
  const sql = "SELECT COUNT(*)::bigint AS n FROM " + quoteRelation(opts.table) + " t" + filt.sql;
  try {
    const rows = await execHealthQuery(opts.query, sql, filt.params);
    const n = rows[0] && rows[0].n != null ? Number(rows[0].n) : 0;
    return { rows: Number.isFinite(n) ? n : 0, error: null };
  } catch (e: unknown) {
    logMaskedSetupError("importHealth/count", e);
    return { rows: null, error: publicImportHealthDetail(e) };
  }
}

export function rankHealth(status: ImportHealthStatus): number {
  if (status === "failed") return 5;
  if (status === "partial") return 4;
  if (status === "stale") return 3;
  if (status === "running") return 2;
  if (status === "queued") return 1;
  return 0;
}

export function worstHealth(statuses: ImportHealthStatus[]): ImportHealthStatus {
  let worst: ImportHealthStatus = "fresh";
  for (let i = 0; i < statuses.length; i++) {
    if (rankHealth(statuses[i]) > rankHealth(worst)) worst = statuses[i];
  }
  return worst;
}

export function classifyDomainHealth(input: {
  missingRequired: boolean;
  missingOptionalOnly: boolean;
  tablesMissingRequired: number;
  tablesExpectedRequired: number;
  emptyWhileSiblingsHaveRows: boolean;
  loadStale: boolean;
  watermarkFailed: boolean;
  runningTooLong: boolean;
  watermarkRunning: boolean;
  watermarkQueued: boolean;
  reconPartial: boolean;
  coveragePartial?: boolean;
  hasRows: boolean;
  hasStamp: boolean;
  hasFreshClock: boolean;
  present: boolean;
}): ImportHealthStatus {
  if (input.watermarkFailed) return "failed";
  if (input.missingRequired && input.emptyWhileSiblingsHaveRows) return "failed";
  if (input.emptyWhileSiblingsHaveRows) return "failed";
  if (input.tablesMissingRequired > 0 && input.tablesExpectedRequired > input.tablesMissingRequired) {
    return "partial";
  }
  if (input.reconPartial || input.coveragePartial) return "partial";
  if (input.loadStale || input.runningTooLong) return "stale";
  if (input.watermarkRunning) return "running";
  if (input.watermarkQueued) return "queued";
  if (input.hasFreshClock) return "fresh";
  if (input.hasRows || input.hasStamp) return "stale";
  if (input.present && !input.hasRows) return input.emptyWhileSiblingsHaveRows ? "failed" : "partial";
  if (input.missingOptionalOnly || input.missingRequired) return "partial";
  return "partial";
}

export function formatRowDelta(delta: number | null): string {
  if (delta == null || !Number.isFinite(delta)) return "";
  if (delta === 0) return "Δ 0";
  const abs = Math.abs(delta).toLocaleString("en-US");
  return delta > 0 ? "Δ +" + abs : "Δ −" + abs;
}

export function formatRowCount(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US");
}

export function healthBanner(status: ImportHealthStatus): { tone: "ok" | "stale" | "partial" | "failed" | "running" | "queued"; text: string } {
  if (status === "failed") {
    return {
      tone: "failed",
      text: "An Inform domain failed to land or is empty while other domains loaded. Confirm tonight’s extract before trusting those dashes.",
    };
  }
  if (status === "partial") {
    return {
      tone: "partial",
      text: "Some Inform tables landed incompletely — missing siblings, header/line gaps, or empty required extracts. Treat those domains as partial.",
    };
  }
  if (status === "stale") {
    return {
      tone: "stale",
      text:
        "Last extract load is older than " +
        FRESHNESS_STALE_HOURS +
        " hours, or a job has been running longer than " +
        RUNNING_STALE_HOURS +
        " hours. Calendar book-through alone is not Fresh. Confirm tonight’s warehouse sync finished before trusting live dashboards.",
    };
  }
  if (status === "running") {
    return {
      tone: "running",
      text: "An Inform extract is still running. Dashboards may move until it finishes.",
    };
  }
  if (status === "queued") {
    return {
      tone: "queued",
      text: "An Inform extract is queued and has not started landing yet.",
    };
  }
  return {
    tone: "ok",
    text:
      "Inform extracts look healthy for this tenant. Last-success / load / max data timestamps are less than " +
      FRESHNESS_STALE_HOURS +
      " hours old (America/New_York). Calendar book-through alone is not Fresh.",
  };
}

export function summarizeHealth(status: ImportHealthStatus): string {
  if (status === "failed") return "Failed";
  if (status === "partial") return "Partial";
  if (status === "stale") return "Stale";
  if (status === "running") return "Running";
  if (status === "queued") return "Queued";
  return "Healthy";
}

export function biDomainStatuses(domains: ImportHealthDomain[]): ImportHealthStatus[] {
  const statuses: ImportHealthStatus[] = [];
  for (let i = 0; i < domains.length; i++) {
    if (isCrmInformDomainId(domains[i].id)) continue;
    if (domains[i].missing) continue;
    statuses.push(domains[i].status);
  }
  return statuses;
}

export function watermarkLooksFailed(status: string, error: string): boolean {
  const blob = (String(status || "") + " " + String(error || "")).toLowerCase();
  if (!blob.trim()) return false;
  if (/\b(ok|success|succeeded|complete|completed|done)\b/.test(blob) && !/(fail|error|abort)/.test(blob)) {
    return false;
  }
  return /(fail|error|abort|partial|incomplete|timeout)/.test(blob);
}

export function watermarkLooksRunning(status: string): boolean {
  const blob = String(status || "").toLowerCase();
  return /\b(running|in[_ ]?progress|started|loading|syncing)\b/.test(blob);
}

export function watermarkLooksQueued(status: string): boolean {
  const blob = String(status || "").toLowerCase();
  return /\b(queued|pending|scheduled|waiting)\b/.test(blob);
}

export function classifyWatermarkJob(status: string, error: string): ImportHealthJobState {
  if (watermarkLooksFailed(status, error)) return "failed";
  if (watermarkLooksRunning(status)) return "running";
  if (watermarkLooksQueued(status)) return "queued";
  const blob = (String(status || "") + " " + String(error || "")).toLowerCase();
  if (/\b(ok|success|succeeded|complete|completed|done)\b/.test(blob)) return "success";
  return "unknown";
}

function tablesForDomain(domainId: string, extra?: HealthTableDef[]) {
  const out: HealthTableDef[] = [];
  const source = extra && extra.length ? extra : HEALTH_TABLES;
  for (let i = 0; i < source.length; i++) {
    if (source[i].domainId === domainId) out.push(source[i]);
  }
  return out;
}

async function countDefinedTables(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  defs: HealthTableDef[];
  companyTag: string;
  previous?: Record<string, number> | null;
}): Promise<ImportHealthTableCount[]> {
  const jobs = opts.defs.map(function (def) {
    const table = findSchemaTable(opts.schema.byTable, def.table);
    if (!table) {
      return Promise.resolve({
        table: def.table,
        present: false,
        rows: null,
        delta: null,
        error: null,
      } as ImportHealthTableCount);
    }
    const cols = opts.schema.byTable[table] || [];
    const tenantCol = pickTenantColumn(colNames(cols));
    return countTableRows({
      query: opts.query,
      table: table,
      tenantCol: tenantCol,
      companyTag: opts.companyTag,
    }).then(function (result) {
      const prior = opts.previous && opts.previous[def.table];
      return {
        table: def.table,
        present: true,
        rows: result.rows,
        delta: result.rows != null && prior != null ? result.rows - prior : null,
        error: result.error,
      } as ImportHealthTableCount;
    });
  });
  return Promise.all(jobs);
}

function sumRows(tables: ImportHealthTableCount[]) {
  let total = 0;
  let saw = false;
  for (let i = 0; i < tables.length; i++) {
    if (tables[i].rows == null) continue;
    saw = true;
    total += tables[i].rows || 0;
  }
  return saw ? total : null;
}

function sumDelta(tables: ImportHealthTableCount[]) {
  let total = 0;
  let saw = false;
  for (let i = 0; i < tables.length; i++) {
    if (tables[i].delta == null) continue;
    saw = true;
    total += tables[i].delta || 0;
  }
  return saw ? total : null;
}

export function buildDomainHealth(opts: {
  id: string;
  label: string;
  freshness?: FreshnessDomainRow | null;
  tables: ImportHealthTableCount[];
  defs: HealthTableDef[];
  siblingsHaveRows: boolean;
  loadStale: boolean;
  watermarkFailed: boolean;
  runningTooLong: boolean;
  watermarkRunning: boolean;
  watermarkQueued: boolean;
  reconPartial: boolean;
  now?: Date;
}): ImportHealthDomain {
  const defs = opts.defs;
  let missingRequired = false;
  let missingOptionalOnly = true;
  let tablesMissingRequired = 0;
  let tablesExpectedRequired = 0;
  let present = false;
  let hasRows = false;
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const row = opts.tables.filter(function (t) {
      return t.table === def.table;
    })[0];
    const isPresent = !!(row && row.present);
    if (isPresent) present = true;
    if (isPresent && row && (row.rows || 0) > 0) hasRows = true;
    if (def.required) {
      tablesExpectedRequired += 1;
      missingOptionalOnly = false;
      if (!isPresent) {
        missingRequired = true;
        tablesMissingRequired += 1;
      }
    }
  }
  const emptyWhileSiblingsHaveRows = present && !hasRows && opts.siblingsHaveRows && tablesExpectedRequired > 0;
  const coveragePartial = receiptFeedCoveragePartial(opts.tables);
  const stamp = opts.freshness ? opts.freshness.stamp : null;
  const status = classifyDomainHealth({
    missingRequired: missingRequired && !present,
    missingOptionalOnly: missingOptionalOnly && !present,
    tablesMissingRequired: tablesMissingRequired,
    tablesExpectedRequired: tablesExpectedRequired,
    emptyWhileSiblingsHaveRows: emptyWhileSiblingsHaveRows,
    loadStale: opts.loadStale,
    watermarkFailed: opts.watermarkFailed,
    runningTooLong: opts.runningTooLong,
    watermarkRunning: opts.watermarkRunning,
    watermarkQueued: opts.watermarkQueued,
    reconPartial: opts.reconPartial,
    coveragePartial: coveragePartial,
    hasRows: hasRows,
    hasStamp: !!(stamp && stamp.iso),
    hasFreshClock: !!(stamp && stamp.iso && isFreshClock(stamp.iso, opts.now)),
    present: present,
  });
  let note = opts.freshness && opts.freshness.note ? opts.freshness.note : "";
  if (status === "failed" && emptyWhileSiblingsHaveRows) {
    note = "This domain is empty while other Inform extracts have rows.";
  } else if (status === "partial" && coveragePartial) {
    note = NO_RECEIPT_DATA_NOTE;
  } else if (status === "partial" && tablesMissingRequired > 0) {
    note = "A required sibling table is missing on Neon for this tenant.";
  } else if (status === "partial" && opts.reconPartial) {
    note = "Reconciliation found an obvious key-coverage gap in this domain.";
  } else if (status === "stale" && opts.runningTooLong) {
    note = "Extract job has been running longer than " + RUNNING_STALE_HOURS + " hours.";
  } else if (status === "stale") {
    note =
      stamp && stamp.kind === "as-of"
        ? "Calendar book-through is not Fresh — no last-success timestamp younger than " +
          FRESHNESS_STALE_HOURS +
          " hours."
        : "Extract load timestamp is older than " + FRESHNESS_STALE_HOURS + " hours.";
  } else if (status === "running") {
    note = "Extract watermark is still running.";
  } else if (status === "queued") {
    note = "Extract watermark is queued.";
  }
  return {
    id: opts.id,
    label: opts.label,
    status: status,
    lastSuccess: stamp,
    asOf: opts.freshness ? opts.freshness.asOf : null,
    missing: !present,
    note: note,
    tables: opts.tables,
    rowTotal: sumRows(opts.tables),
    rowDelta: sumDelta(opts.tables),
  };
}

async function loadWatermarkJobs(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
  now: Date;
}): Promise<{
  errors: ImportHealthError[];
  jobState: ImportHealthJobState;
  runningTooLong: boolean;
  lastFail: ImportHealthLastFail | null;
  domainOverlays: Record<string, DomainJobOverlay>;
}> {
  const names = listWatermarkTables(opts.schema.tableNames);
  const out: ImportHealthError[] = [];
  let jobState: ImportHealthJobState = "unknown";
  let runningTooLong = false;
  let lastFail: ImportHealthLastFail | null = null;
  const domainOverlays: Record<string, DomainJobOverlay> = {};
  for (let i = 0; i < names.length; i++) {
    const table = names[i];
    if (!isWatermarkTableName(table)) continue;
    const cols = opts.schema.byTable[table] || [];
    const namesList = colNames(cols);
    const stampCol = pickWatermarkStampColumn(namesList);
    const statusCol = pickNamedColumn(namesList, JOB_STATUS_CANDIDATES);
    const errorCol = pickNamedColumn(namesList, JOB_ERROR_CANDIDATES);
    const startedCol = pickNamedColumn(namesList, JOB_STARTED_CANDIDATES);
    const finishedCol = pickNamedColumn(namesList, JOB_FINISHED_CANDIDATES);
    const queuedCol = pickNamedColumn(namesList, JOB_QUEUED_CANDIDATES);
    const failedAtCol = pickNamedColumn(namesList, JOB_FAILED_AT_CANDIDATES);
    const nameCol = pickNamedColumn(namesList, JOB_NAME_CANDIDATES);
    if (!statusCol && !errorCol && !startedCol && !finishedCol && !stampCol) continue;
    const tenantCol = pickTenantColumn(namesList);
    const filt = tenantPred("t", tenantCol, opts.companyTag, 1);
    const select: string[] = [];
    if (statusCol) select.push(quoteIdent(statusCol) + " AS status");
    if (errorCol) select.push(quoteIdent(errorCol) + " AS detail");
    if (stampCol) select.push(quoteIdent(stampCol) + "::text AS stamp");
    if (startedCol) select.push(quoteIdent(startedCol) + "::text AS started");
    if (finishedCol) select.push(quoteIdent(finishedCol) + "::text AS finished");
    if (queuedCol) select.push(quoteIdent(queuedCol) + "::text AS queued");
    if (failedAtCol) select.push(quoteIdent(failedAtCol) + "::text AS failed_at");
    if (nameCol) select.push(quoteIdent(nameCol) + " AS job_name");
    const orderCol = stampCol || finishedCol || startedCol || queuedCol;
    const order = orderCol ? " ORDER BY t." + quoteIdent(orderCol) + " DESC" : "";
    const sql =
      "SELECT " +
      select.join(", ") +
      " FROM " +
      quoteRelation(table) +
      " t" +
      filt.sql +
      order +
      " LIMIT 8";
    try {
      const rows = await execHealthQuery(opts.query, sql, filt.params);
      for (let r = 0; r < rows.length; r++) {
        const status = String(rows[r].status == null ? "" : rows[r].status).trim();
        const detail = String(rows[r].detail == null ? "" : rows[r].detail).trim();
        const startedAt = isoStamp(rows[r].started);
        const finishedAt = isoStamp(rows[r].finished);
        const queuedAt = isoStamp(rows[r].queued);
        const failedAt = isoStamp(rows[r].failed_at);
        const loadedAt = isoStamp(rows[r].stamp);
        const classified = classifyLifecycleStatus(status) || classifyWatermarkJob(status, detail);
        const state = inferLifecycleFromRow({
          status: classified === "unknown" ? null : classified,
          startedAt: startedAt,
          finishedAt: finishedAt,
          queuedAt: queuedAt,
          failedAt: failedAt,
          error: detail || null,
          loadedAt: loadedAt,
        });
        if (r === 0) jobState = preferJobState(jobState, state);
        const runStart = startedAt || loadedAt;
        const tooLong = state === "running" && isJobRunningStale(runStart, opts.now);
        if (tooLong) runningTooLong = true;
        applyJobOverlay(domainOverlays, matchJobToDomain(String(rows[r].job_name || table)), state, tooLong);
        if (state !== "failed") continue;
        const fail = {
          source: quoteRelation(table),
          summary: status || "Extract reported a failure",
          status: status,
          detail: detail.slice(0, 280),
        };
        out.push(fail);
        if (!lastFail) {
          lastFail = {
            iso: failedAt || finishedAt || loadedAt,
            source: fail.source,
            summary: fail.summary,
          };
        }
      }
    } catch {
      // Watermark / job-log reads are best-effort so extract stamps still return.
    }
  }
  return {
    errors: out,
    jobState: jobState,
    runningTooLong: runningTooLong,
    lastFail: lastFail,
    domainOverlays: domainOverlays,
  };
}

export const SNAPSHOT_MIN_INTERVAL_MS = 60 * 60 * 1000;

export function shouldWriteSnapshot(opts: {
  previousCapturedAt: string | null;
  now?: Date;
  countsChanged: boolean;
  intervalMs?: number;
}) {
  if (!opts.previousCapturedAt) return true;
  if (opts.countsChanged) return true;
  const prev = new Date(opts.previousCapturedAt);
  if (isNaN(prev.getTime())) return true;
  const now = opts.now || new Date();
  const gap = opts.intervalMs == null ? SNAPSHOT_MIN_INTERVAL_MS : opts.intervalMs;
  return now.getTime() - prev.getTime() >= gap;
}

export function countsChanged(previous: Record<string, number> | null, next: Record<string, number> | null) {
  if (!previous || !next) return true;
  const keys: Record<string, boolean> = {};
  const prevKeys = Object.keys(previous);
  const nextKeys = Object.keys(next);
  for (let i = 0; i < prevKeys.length; i++) keys[prevKeys[i]] = true;
  for (let i = 0; i < nextKeys.length; i++) keys[nextKeys[i]] = true;
  const all = Object.keys(keys);
  for (let i = 0; i < all.length; i++) {
    if ((previous[all[i]] || 0) !== (next[all[i]] || 0)) return true;
  }
  return false;
}

export function previousCountsFromSnapshot(payload: unknown): Record<string, number> | null {
  if (!payload || typeof payload !== "object") return null;
  const tables = (payload as { tables?: unknown }).tables;
  if (!Array.isArray(tables)) return null;
  const out: Record<string, number> = {};
  for (let i = 0; i < tables.length; i++) {
    const row = tables[i] as { table?: unknown; rows?: unknown };
    const table = String(row.table || "").trim();
    const rows = row.rows == null ? NaN : Number(row.rows);
    if (!table || !Number.isFinite(rows)) continue;
    out[table] = rows;
  }
  return Object.keys(out).length ? out : null;
}

export function snapshotPayloadFromDomains(domains: ImportHealthDomain[]) {
  const tables: { table: string; rows: number | null; status: ImportHealthStatus }[] = [];
  for (let i = 0; i < domains.length; i++) {
    for (let t = 0; t < domains[i].tables.length; t++) {
      tables.push({
        table: domains[i].tables[t].table,
        rows: domains[i].tables[t].rows,
        status: domains[i].status,
      });
    }
  }
  return { tables: tables };
}

export async function loadImportHealth(opts: {
  companyTag: string;
  query?: ImportHealthQueryFn;
  crmQuery?: ImportHealthQueryFn | null;
  crmLicensed?: boolean;
  crmConfigured?: boolean;
  now?: Date;
  previousCounts?: Record<string, number> | null;
  reconPartialIds?: string[];
}): Promise<ImportHealthReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const now = opts.now || new Date();
  const [freshness, schema] = await Promise.all([
    loadDataFreshness({ companyTag: companyTag, query: opts.query, now: now }),
    loadPublicSchema(opts.query),
  ]);

  const biCounts = await countDefinedTables({
    query: opts.query,
    schema: schema,
    defs: HEALTH_TABLES,
    companyTag: companyTag,
    previous: opts.previousCounts || null,
  });

  const siblingsHaveRows = biCounts.some(function (row) {
    return (row.rows || 0) > 0;
  });

  const watermark = await loadWatermarkJobs({
    query: opts.query,
    schema: schema,
    companyTag: companyTag,
    now: now,
  });
  const errors = watermark.errors;
  const jobState = inferJobStateFromExtract({
    jobState: watermark.jobState,
    overallKind: freshness.overall ? freshness.overall.kind : null,
    overallIso: freshness.overall ? freshness.overall.iso : null,
  });
  const watermarkFailed = errors.length > 0 || jobState === "failed";
  const watermarkRunning = jobState === "running" && !watermark.runningTooLong;
  const watermarkQueued = jobState === "queued";
  const runningTooLong = watermark.runningTooLong;

  const reconPartial: Record<string, boolean> = {};
  const reconIds = opts.reconPartialIds || [];
  for (let i = 0; i < reconIds.length; i++) reconPartial[reconIds[i]] = true;

  const domains: ImportHealthDomain[] = [];
  for (let d = 0; d < FRESHNESS_DOMAINS.length; d++) {
    const def = FRESHNESS_DOMAINS[d];
    const tables = biCounts.filter(function (row) {
      return tablesForDomain(def.id).some(function (item) {
        return item.table === row.table;
      });
    });
    const freshRow = freshness.domains.filter(function (row) {
      return row.id === def.id;
    })[0];
    const loadStale = !!(freshRow && freshRow.stamp && !isFreshClock(freshRow.stamp.iso, now));
    const overlay = jobOverlayFor(watermark.domainOverlays, def.id);
    domains.push(
      buildDomainHealth({
        id: def.id,
        label: def.label,
        freshness: freshRow || null,
        tables: tables,
        defs: tablesForDomain(def.id),
        siblingsHaveRows: siblingsHaveRows,
        loadStale: loadStale,
        watermarkFailed: overlay.watermarkFailed,
        runningTooLong: overlay.runningTooLong,
        watermarkRunning: overlay.watermarkRunning,
        watermarkQueued: overlay.watermarkQueued,
        reconPartial: !!reconPartial[def.id],
        now: now,
      })
    );
  }

  const crmLicensed = opts.crmLicensed === true;
  const crmConfigured = opts.crmConfigured != null ? !!opts.crmConfigured : !!opts.crmQuery;
  let crmPresent = false;
  let crmDomainStatus: ImportHealthStatus | null = null;
  let crmDomainNote = "";
  let crmProbeFailed = false;
  let crmProbeDetail = "";

  if (crmLicensed && crmConfigured && opts.crmQuery) {
    try {
      const crmSchema = await loadPublicSchema(opts.crmQuery);
      const crmCounts = await countDefinedTables({
        query: opts.crmQuery,
        schema: crmSchema,
        defs: CRM_HEALTH_TABLES,
        companyTag: companyTag,
        previous: opts.previousCounts || null,
      });
      crmPresent = domainHasPresentTables(crmCounts);
      if (crmPresent) {
        const crmDomain = buildDomainHealth({
          id: CRM_INFORM_DOMAIN.id,
          label: CRM_INFORM_DOMAIN.label,
          freshness: null,
          tables: crmCounts,
          defs: CRM_HEALTH_TABLES,
          siblingsHaveRows: true,
          loadStale: false,
          watermarkFailed: false,
          runningTooLong: false,
          watermarkRunning: false,
          watermarkQueued: false,
          reconPartial: !!reconPartial[CRM_INFORM_DOMAIN.id],
          now: now,
        });
        crmDomainStatus = crmDomain.status;
        crmDomainNote = crmDomain.note;
        domains.push(crmDomain);
      }
    } catch (e: unknown) {
      logMaskedSetupError("importHealth/crm-inform", e);
      crmProbeFailed = true;
      crmProbeDetail = publicImportHealthDetail(e, IMPORT_HEALTH_PROBE_PUBLIC);
      errors.push({
        source: "CRM Inform",
        summary: "Could not read CRM Inform tables",
        status: "error",
        detail: crmProbeDetail,
      });
      domains.push({
        id: CRM_INFORM_DOMAIN.id,
        label: CRM_INFORM_DOMAIN.label,
        status: "failed",
        lastSuccess: null,
        asOf: null,
        missing: true,
        note: "CRM Inform warehouse could not be read. Ask Mike CRM accounts and contacts may still load on their own APIs.",
        tables: [],
        rowTotal: null,
        rowDelta: null,
      });
      crmDomainStatus = "failed";
      crmPresent = true;
    }
  }

  for (let i = 0; i < biCounts.length; i++) {
    if (!biCounts[i].error) continue;
    errors.push({
      source: quoteRelation(biCounts[i].table),
      summary: "Row count failed",
      status: "error",
      detail: publicImportHealthDetail(biCounts[i].error),
    });
  }

  let biStatus = worstHealth(biDomainStatuses(domains));
  if (watermarkFailed && rankHealth(biStatus) < rankHealth("failed")) biStatus = "failed";
  if (runningTooLong && rankHealth(biStatus) < rankHealth("stale")) biStatus = "stale";
  if (freshness.stale && rankHealth(biStatus) < rankHealth("stale")) biStatus = "stale";
  if (watermarkRunning && rankHealth(biStatus) < rankHealth("running")) biStatus = "running";
  if (watermarkQueued && rankHealth(biStatus) < rankHealth("queued")) biStatus = "queued";

  const products: ImportHealthProducts = {
    bi: classifyBiProduct(biStatus),
    crm: classifyCrmProduct({
      licensed: crmLicensed,
      configured: crmConfigured,
      present: crmPresent,
      domainStatus: crmDomainStatus,
      domainNote: crmDomainNote,
      probeFailed: crmProbeFailed,
      probeDetail: crmProbeDetail,
    }),
  };

  const overallStatus = worstHealth(activatedProductStatuses(products));

  return {
    timezone: freshness.timezone,
    overall: freshness.overall,
    overallStatus: overallStatus,
    stale: freshness.stale || overallStatus === "stale",
    staleHours: FRESHNESS_STALE_HOURS,
    runningStaleHours: RUNNING_STALE_HOURS,
    jobState: jobState,
    lastFail: watermark.lastFail,
    thresholds: { lastSuccessHours: LAST_SUCCESS_STALE_HOURS, runningHours: RUNNING_STALE_HOURS },
    sourceMode: freshness.sourceMode,
    sourceSummary: freshness.sourceSummary,
    products: products,
    domains: domains,
    errors: errors,
    snapshotAt: null,
    snapshotNote: "",
    freshness: freshness,
  };
}
