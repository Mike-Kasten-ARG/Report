/**
 * Workspace Data freshness: when this tenant's Inform NTE extract last landed on Neon.
 * Prefer a sync watermark / load-log table if information_schema finds one.
 * Else MAX(loaded_at / extract_ts / ingested_at) on known nte_* domain tables.
 * Else MAX of the domain's business date (as-of), never an invented table.
 */

import { formatDateISO, parseDateParts } from "./format/display";
import { sqlDate } from "./sqlDate";
import { capIsoToNyToday } from "./years";

export const FRESHNESS_TZ = "America/New_York";
/** Fresh = a real last-success / load / max timestamp younger than this. Book-through dates are not a clock. */
export const FRESHNESS_STALE_HOURS = 24;

export type FreshnessKind = "watermark" | "load" | "as-of";

export type FreshnessStamp = {
  iso: string | null;
  kind: FreshnessKind;
  source: string;
  nyLabel: string;
  relative: string;
};

export type FreshnessDomainRow = {
  id: string;
  label: string;
  stamp: FreshnessStamp | null;
  asOf: FreshnessStamp | null;
  missing: boolean;
  note: string;
};

export type FreshnessReport = {
  timezone: string;
  overall: FreshnessStamp | null;
  stale: boolean;
  domains: FreshnessDomainRow[];
  sourceMode: "watermark" | "load-column" | "as-of-fallback" | "empty";
  sourceSummary: string;
};

export type FreshnessDomainDef = {
  id: string;
  label: string;
  tables: string[];
  fallbackColumns: string[];
};

export const FRESHNESS_DOMAINS: FreshnessDomainDef[] = [
  { id: "invoices", label: "Invoices", tables: ["nte_invoice_h"], fallbackColumns: ["inv_date"] },
  { id: "ar", label: "AR", tables: ["nte_accounting_open_ar"], fallbackColumns: ["invoice_date"] },
  { id: "ap", label: "AP", tables: ["nte_accounting_open_ap"], fallbackColumns: ["invoice_date"] },
  { id: "inventory", label: "Inventory", tables: ["nte_inventory_value", "nte_inventory_status"], fallbackColumns: [] },
  { id: "open-orders", label: "Open orders", tables: ["nte_so_h"], fallbackColumns: ["ord_date", "date"] },
  { id: "purchasing", label: "Purchasing", tables: ["nte_po_h"], fallbackColumns: ["po_date"] },
  { id: "quotes", label: "Quotes", tables: ["nte_quotes_h"], fallbackColumns: ["quote_date", "date"] },
  { id: "gl", label: "GL", tables: ["nte_glb"], fallbackColumns: [] },
];

export const LOAD_COLUMN_CANDIDATES = [
  "loaded_at",
  "extract_ts",
  "ingested_at",
  "load_ts",
  "extract_at",
  "sync_at",
  "last_loaded_at",
  "watermark_at",
];

export const WATERMARK_STAMP_CANDIDATES = [
  "loaded_at",
  "extract_ts",
  "ingested_at",
  "watermark_at",
  "finished_at",
  "completed_at",
  "sync_at",
  "last_sync_at",
  "last_loaded_at",
  "as_of",
  "load_ts",
  "extract_at",
  "watermark",
];

const WATERMARK_TABLE_RE =
  /(watermark|sync_log|load_log|etl_log|extract_log|ingest_log|nte_sync|data_sync|inform_load|nte_load|etl_run|sync_run|import_log|job_log|pipeline_run|sync_job)/i;

export type SchemaColumn = { table: string; name: string; dataType: string };

export type FreshnessQueryFn = (text: string, params?: unknown[]) => Promise<unknown>;

type TableCols = Record<string, SchemaColumn[]>;

export function quoteIdent(name: string) {
  return '"' + String(name || "").replace(/"/g, '""') + '"';
}

export function quoteRelation(table: string) {
  return "public." + quoteIdent(table);
}

export function isWatermarkTableName(name: string) {
  const n = String(name || "").trim();
  if (!n) return false;
  const lower = n.toLowerCase();
  if (lower.indexOf("nte_invoice") >= 0) return false;
  if (lower.indexOf("nte_accounting") >= 0) return false;
  if (lower.indexOf("nte_inventory") >= 0) return false;
  if (lower.indexOf("nte_po_") >= 0) return false;
  if (lower.indexOf("nte_so_") >= 0) return false;
  if (lower === "nte_glb" || lower.indexOf("nte_gl_") >= 0) return false;
  if (lower.indexOf("nte_quotes") >= 0) return false;
  if (lower.indexOf("nte_customer") >= 0) return false;
  return WATERMARK_TABLE_RE.test(n);
}

function normCol(name: string) {
  return String(name || "")
    .toLowerCase()
    .replace(/#/g, "num")
    .replace(/[^a-z0-9]+/g, "");
}

export function pickNamedColumn(columns: string[], candidates: string[]) {
  const cols = Array.isArray(columns) ? columns : [];
  for (let i = 0; i < candidates.length; i++) {
    const want = normCol(candidates[i]);
    for (let j = 0; j < cols.length; j++) {
      if (normCol(cols[j]) === want) return cols[j];
    }
  }
  return null;
}

export function pickLoadColumn(columns: string[]) {
  return pickNamedColumn(columns, LOAD_COLUMN_CANDIDATES);
}

export function pickWatermarkStampColumn(columns: string[]) {
  return pickNamedColumn(columns, WATERMARK_STAMP_CANDIDATES);
}

export function pickTenantColumn(columns: string[]) {
  return pickNamedColumn(columns, ["tenant_id"]);
}

export function pickFallbackColumn(columns: string[], candidates: string[]) {
  return pickNamedColumn(columns, candidates);
}

function isTimestampType(dataType: string) {
  const t = String(dataType || "").toLowerCase();
  return t.indexOf("timestamp") >= 0 || t === "date" || t === "timestamptz";
}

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

async function execQuery(query: FreshnessQueryFn | undefined, text: string, params?: unknown[]) {
  if (query) return asRows(await query(text, params || []));
  return runSql(text, params);
}

export function sourceRef(table: string, column: string) {
  return quoteRelation(table) + "." + quoteIdent(column);
}

function nyDateTime(d: Date) {
  return d.toLocaleString("en-US", {
    timeZone: FRESHNESS_TZ,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function utcCalendarLabel(ymd: string) {
  const bits = ymd.split("-");
  const y = Number(bits[0]);
  const m = Number(bits[1]);
  const d = Number(bits[2]);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function sanitizeStampIso(iso: string, now = new Date()): string | null {
  const parts = parseDateParts(iso);
  if (!parts) return null;
  const date = formatDateISO(parts, "");
  if (!date) return null;
  const timeIdx = iso.indexOf("T");
  if (timeIdx >= 0 && iso.length > 10) {
    return date + iso.slice(timeIdx);
  }
  return capIsoToNyToday(date, now);
}

export function isoStamp(value: unknown, now = new Date()): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return sanitizeStampIso(value.toISOString(), now);
  }
  const t = String(value).trim();
  if (!t) return null;
  if (/^\d{3,4}-\d{2}-\d{2}$/.test(t)) return sanitizeStampIso(t, now);
  const parsed = parseDateParts(t);
  if (parsed && /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(t)) {
    return sanitizeStampIso(formatDateISO(parsed, ""), now);
  }
  const d = new Date(t);
  if (!isNaN(d.getTime())) return sanitizeStampIso(d.toISOString(), now);
  if (/^\d{3,4}-\d{2}-\d{2}/.test(t)) return sanitizeStampIso(t.slice(0, 10), now);
  return null;
}

export function formatNyLabel(iso: string | null, kind: FreshnessKind) {
  if (!iso) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const day = utcCalendarLabel(iso);
    return kind === "as-of" ? "as of " + day : day;
  }
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const label = nyDateTime(d);
  return kind === "as-of" ? "as of " + label : label;
}

export function relativeFromNow(iso: string | null, now = new Date()) {
  if (!iso) return "";
  const raw = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T12:00:00.000Z" : iso;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const ms = now.getTime() - d.getTime();
  if (ms < 0) return "just now";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return minutes <= 1 ? "less than an hour ago" : minutes + " minutes ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : hours + " hours ago";
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : days + " days ago";
}

export function isDateOnlyStamp(iso: string | null) {
  return !!(iso && /^\d{4}-\d{2}-\d{2}$/.test(iso));
}

/**
 * Fresh clock: real as-of / last-success / max timestamp age vs now (America/New_York product clock).
 * Date-only book-through YYYY-MM-DD is never Fresh — it is a books-through label, not last success.
 */
export function isFreshClock(iso: string | null, now = new Date(), hours = FRESHNESS_STALE_HOURS) {
  if (!iso || isDateOnlyStamp(iso)) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  const ageMs = now.getTime() - d.getTime();
  if (ageMs < 0) return true;
  return ageMs < hours * 3600000;
}

export function isStaleLoad(iso: string | null, now = new Date(), hours = FRESHNESS_STALE_HOURS) {
  if (!iso) return false;
  if (isDateOnlyStamp(iso)) return true;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return now.getTime() - d.getTime() > hours * 3600000;
}

export function makeStamp(opts: {
  value: unknown;
  kind: FreshnessKind;
  source: string;
  now?: Date;
}): FreshnessStamp | null {
  const iso = isoStamp(opts.value, opts.now);
  if (!iso) return null;
  return {
    iso: iso,
    kind: opts.kind,
    source: opts.source,
    nyLabel: formatNyLabel(iso, opts.kind),
    relative: relativeFromNow(iso, opts.now),
  };
}

function laterStamp(a: FreshnessStamp | null, b: FreshnessStamp | null) {
  if (!a) return b;
  if (!b) return a;
  const left = a.iso || "";
  const right = b.iso || "";
  return right > left ? b : a;
}

function colNames(cols: SchemaColumn[]) {
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) out.push(cols[i].name);
  return out;
}

function dataTypeOf(cols: SchemaColumn[], name: string) {
  for (let i = 0; i < cols.length; i++) {
    if (cols[i].name === name) return cols[i].dataType;
  }
  return "";
}

function maxExpr(alias: string, column: string, dataType: string) {
  const ref = alias + "." + quoteIdent(column);
  if (isTimestampType(dataType)) return "MAX(" + ref + ")::text";
  const parsed = sqlDate(ref);
  return (
    "MAX(CASE" +
    " WHEN " +
    parsed +
    " IS NULL THEN NULL" +
    " WHEN EXTRACT(YEAR FROM " +
    parsed +
    ") < 1990 THEN NULL" +
    " WHEN " +
    parsed +
    " > ((CURRENT_TIMESTAMP AT TIME ZONE 'America/New_York')::date) THEN NULL" +
    " ELSE " +
    parsed +
    " END)::text"
  );
}

function tenantPred(alias: string, tenantCol: string | null, companyTag: string, paramIndex: number) {
  if (!tenantCol || !companyTag) return { sql: "", params: [] as string[] };
  return {
    sql: " WHERE TRIM(" + alias + "." + quoteIdent(tenantCol) + "::text) = $" + paramIndex,
    params: [companyTag],
  };
}

export function listWatermarkTables(tableNames: string[]) {
  const out: string[] = [];
  for (let i = 0; i < tableNames.length; i++) {
    if (isWatermarkTableName(tableNames[i])) out.push(tableNames[i]);
  }
  return out;
}

function tablesByName(columns: SchemaColumn[]): TableCols {
  const map: TableCols = {};
  for (let i = 0; i < columns.length; i++) {
    const table = columns[i].table;
    if (!map[table]) map[table] = [];
    map[table].push(columns[i]);
  }
  return map;
}

function findTable(byTable: TableCols, wanted: string) {
  if (byTable[wanted]) return wanted;
  const want = wanted.toLowerCase();
  const names = Object.keys(byTable);
  for (let i = 0; i < names.length; i++) {
    if (names[i].toLowerCase() === want) return names[i];
  }
  return null;
}

async function maxFromTable(opts: {
  query: FreshnessQueryFn | undefined;
  table: string;
  column: string;
  dataType: string;
  tenantCol: string | null;
  companyTag: string;
}): Promise<string | null> {
  const filt = tenantPred("t", opts.tenantCol, opts.companyTag, 1);
  const sql =
    "SELECT " +
    maxExpr("t", opts.column, opts.dataType) +
    " AS stamp FROM " +
    quoteRelation(opts.table) +
    " t" +
    filt.sql;
  try {
    const rows = await execQuery(opts.query, sql, filt.params);
    return isoStamp(rows[0] && rows[0].stamp);
  } catch {
    return null;
  }
}

const SOURCE_LABELS: Array<{ re: RegExp; label: string }> = [
  { re: /nte_invoice_d/i, label: "Invoice lines" },
  { re: /nte_invoice/i, label: "Invoices" },
  { re: /nte_so_/i, label: "Sales orders" },
  { re: /nte_inventory_status/i, label: "Inventory status" },
  { re: /nte_inventory/i, label: "Inventory" },
  { re: /nte_po_receipt/i, label: "Receipts" },
  { re: /nte_po_/i, label: "Purchase orders" },
  { re: /nte_accounting_open_ar/i, label: "AR" },
  { re: /nte_accounting_open_ap/i, label: "AP" },
  { re: /nte_quotes/i, label: "Quotes" },
  { re: /nte_glb|nte_gl_/i, label: "GL" },
  { re: /nte_customer/i, label: "Customers" },
  { re: /sync_log|watermark|etl_log|load_log|extract_log/i, label: "Sync" },
];

/** Map a warehouse source/table string to a customer label. Empty if it only named tables. */
export function freshnessSourceLabel(source: unknown, empty = ""): string {
  const text = String(source == null ? "" : source).trim();
  if (!text) return empty;
  const labels: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < SOURCE_LABELS.length; i++) {
    if (!SOURCE_LABELS[i].re.test(text)) continue;
    const label = SOURCE_LABELS[i].label;
    if (seen[label]) continue;
    seen[label] = true;
    labels.push(label);
  }
  if (labels.length) return labels.join(", ");
  if (/nte_|public\.|inform/i.test(text)) return empty;
  return text;
}

function domainNote(kind: FreshnessKind | null, missing: boolean) {
  if (missing) return "This book is not loaded for this company.";
  if (kind === "load" || kind === "watermark") return "Latest load time for this book.";
  if (kind === "as-of") return "Latest book date — no separate load time on this snapshot.";
  return "";
}

export function summarizeSource(opts: {
  sourceMode: FreshnessReport["sourceMode"];
  overall: FreshnessStamp | null;
  domains: FreshnessDomainRow[];
}) {
  if (opts.sourceMode === "empty" || !opts.overall) {
    return "No update time was found for this company.";
  }
  if (opts.sourceMode === "watermark") {
    return "Last successful sync.";
  }
  const refs: string[] = [];
  const seen: Record<string, boolean> = {};
  function add(source: string) {
    const label = freshnessSourceLabel(source);
    if (!label || seen[label]) return;
    seen[label] = true;
    refs.push(label);
  }
  for (let i = 0; i < opts.domains.length; i++) {
    const stamp = opts.domains[i].stamp;
    if (!stamp || stamp.kind !== (opts.sourceMode === "load-column" ? "load" : "as-of")) continue;
    add(stamp.source);
  }
  add(opts.overall.source);
  const named = refs.length ? refs.join(", ") : "";
  if (opts.sourceMode === "load-column") {
    return named ? "Latest load time from " + named + "." : "Latest load time.";
  }
  return named ? "Latest book date from " + named + "." : "Latest book date.";
}

export async function loadDataFreshness(opts: {
  companyTag: string;
  query?: FreshnessQueryFn;
  now?: Date;
}): Promise<FreshnessReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const now = opts.now || new Date();
  const [tableRows, columnRows] = await Promise.all([
    execQuery(
      opts.query,
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
    ),
    execQuery(
      opts.query,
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
  const byTable = tablesByName(columns);

  type MaxJob = {
    key: string;
    kind: FreshnessKind;
    source: string;
    table: string;
    column: string;
    dataType: string;
    tenantCol: string | null;
  };

  const jobs: MaxJob[] = [];
  const watermarkTables = listWatermarkTables(tableNames);
  for (let i = 0; i < watermarkTables.length; i++) {
    const table = watermarkTables[i];
    const cols = byTable[table] || [];
    const names = colNames(cols);
    const stampCol = pickWatermarkStampColumn(names);
    if (!stampCol) continue;
    jobs.push({
      key: "watermark:" + table,
      kind: "watermark",
      source: "MAX(" + sourceRef(table, stampCol) + ")",
      table: table,
      column: stampCol,
      dataType: dataTypeOf(cols, stampCol),
      tenantCol: pickTenantColumn(names),
    });
  }

  type DomainPlan = { def: FreshnessDomainDef; sawTable: boolean; loadKeys: string[]; asOfKeys: string[] };
  const plans: DomainPlan[] = [];
  for (let d = 0; d < FRESHNESS_DOMAINS.length; d++) {
    const def = FRESHNESS_DOMAINS[d];
    const plan: DomainPlan = { def: def, sawTable: false, loadKeys: [], asOfKeys: [] };
    for (let t = 0; t < def.tables.length; t++) {
      const table = findTable(byTable, def.tables[t]);
      if (!table) continue;
      plan.sawTable = true;
      const cols = byTable[table] || [];
      const names = colNames(cols);
      const tenantCol = pickTenantColumn(names);
      const loadCol = pickLoadColumn(names);
      if (loadCol) {
        const key = "load:" + def.id + ":" + table;
        plan.loadKeys.push(key);
        jobs.push({
          key: key,
          kind: "load",
          source: "MAX(" + sourceRef(table, loadCol) + ")",
          table: table,
          column: loadCol,
          dataType: dataTypeOf(cols, loadCol),
          tenantCol: tenantCol,
        });
      }
      const fallbackCol = pickFallbackColumn(names, def.fallbackColumns);
      if (fallbackCol && fallbackCol !== loadCol) {
        const key = "as-of:" + def.id + ":" + table;
        plan.asOfKeys.push(key);
        jobs.push({
          key: key,
          kind: "as-of",
          source: "MAX(" + sourceRef(table, fallbackCol) + ")",
          table: table,
          column: fallbackCol,
          dataType: dataTypeOf(cols, fallbackCol),
          tenantCol: tenantCol,
        });
      }
    }
    plans.push(plan);
  }

  const jobValues = await Promise.all(
    jobs.map(function (job) {
      return maxFromTable({
        query: opts.query,
        table: job.table,
        column: job.column,
        dataType: job.dataType,
        tenantCol: job.tenantCol,
        companyTag: companyTag,
      });
    })
  );
  const stamps: Record<string, FreshnessStamp | null> = {};
  for (let i = 0; i < jobs.length; i++) {
    stamps[jobs[i].key] = makeStamp({
      value: jobValues[i],
      kind: jobs[i].kind,
      source: jobs[i].source,
      now: now,
    });
  }

  let watermarkStamp: FreshnessStamp | null = null;
  for (let i = 0; i < jobs.length; i++) {
    if (jobs[i].kind !== "watermark") continue;
    watermarkStamp = laterStamp(watermarkStamp, stamps[jobs[i].key]);
  }

  const domains: FreshnessDomainRow[] = [];
  for (let d = 0; d < plans.length; d++) {
    const plan = plans[d];
    let loadStamp: FreshnessStamp | null = null;
    let asOfStamp: FreshnessStamp | null = null;
    for (let i = 0; i < plan.loadKeys.length; i++) loadStamp = laterStamp(loadStamp, stamps[plan.loadKeys[i]]);
    for (let i = 0; i < plan.asOfKeys.length; i++) asOfStamp = laterStamp(asOfStamp, stamps[plan.asOfKeys[i]]);
    const stamp = loadStamp || asOfStamp;
    domains.push({
      id: plan.def.id,
      label: plan.def.label,
      stamp: stamp,
      asOf: loadStamp && asOfStamp ? asOfStamp : null,
      missing: !plan.sawTable,
      note: domainNote(stamp ? stamp.kind : null, !plan.sawTable),
    });
  }

  let sourceMode: FreshnessReport["sourceMode"] = "empty";
  let overall: FreshnessStamp | null = null;
  if (watermarkStamp) {
    sourceMode = "watermark";
    overall = watermarkStamp;
  } else {
    let loadOverall: FreshnessStamp | null = null;
    let asOfOverall: FreshnessStamp | null = null;
    for (let i = 0; i < domains.length; i++) {
      const stamp = domains[i].stamp;
      if (!stamp) continue;
      if (stamp.kind === "load") loadOverall = laterStamp(loadOverall, stamp);
      if (stamp.kind === "as-of") asOfOverall = laterStamp(asOfOverall, stamp);
    }
    if (loadOverall) {
      sourceMode = "load-column";
      overall = loadOverall;
    } else if (asOfOverall) {
      sourceMode = "as-of-fallback";
      overall = asOfOverall;
    }
  }

  const stale = overall ? !isFreshClock(overall.iso, now) : false;

  return {
    timezone: FRESHNESS_TZ,
    overall: overall,
    stale: stale,
    domains: domains,
    sourceMode: sourceMode,
    sourceSummary: summarizeSource({ sourceMode: sourceMode, overall: overall, domains: domains }),
  };
}
