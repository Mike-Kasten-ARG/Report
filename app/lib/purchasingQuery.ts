// @ts-nocheck
import { parseYearMonth } from "./parseYearMonth";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { nyCalendarIso, ytdLytdWindow } from "./years";

export const OPEN_ROW_MAX = 400;
export const LATE_ROW_MAX = 400;
export const RECEIPT_ROW_MAX = 400;
export const VENDOR_ROW_MAX = 500;
export const AGED_OPEN_DAYS = 14;

/** A parsed promise/request date already before America/New_York today. */
export function pastDuePredicateSql(dueExpr) {
  if (!dueExpr) return "FALSE";
  return "(" + dueExpr + ") < " + QUOTE_DASHBOARD_TODAY_SQL;
}

/** No parsed promise date, and the PO date is agedDays or older (14+ days uses <= NY today - 14). */
export function agedMissingDuePredicateSql(dueExpr, poDateExpr, agedDays) {
  const aged = Number(agedDays) || AGED_OPEN_DAYS;
  const agedSql = poDateExpr ? poDateExpr + " <= (" + QUOTE_DASHBOARD_TODAY_SQL + " - " + aged + ")" : "FALSE";
  if (!dueExpr) return agedSql;
  if (!poDateExpr) return "FALSE";
  return "((" + dueExpr + ") IS NULL AND " + agedSql + ")";
}

/** Past the due date, or aged from the PO date when that due date is missing. */
export function lateOpenPredicateSql(dueExpr, poDateExpr, agedDays) {
  const past = pastDuePredicateSql(dueExpr);
  const aged = agedMissingDuePredicateSql(dueExpr, poDateExpr, agedDays);
  if (past === "FALSE") return aged;
  if (aged === "FALSE") return past;
  return "(" + past + " OR " + aged + ")";
}

/**
 * Shared SELECT list for Overview KPIs, Late Inbound totals, and Morning Brief.
 * Same past-promise / aged-no-date predicates; optional open-$ sums when a money expr exists.
 * Callers attach FROM nte_po_h and the tenant filter in purchasingLib.
 */
export function lateOpenSplitSelectSql(dueExpr, poDateExpr, agedDays, openValueExpr) {
  const past = pastDuePredicateSql(dueExpr);
  const aged = agedMissingDuePredicateSql(dueExpr, poDateExpr, agedDays);
  const pastValue = openValueExpr
    ? "COALESCE(SUM(" + openValueExpr + ") FILTER (WHERE " + past + "), 0)"
    : "NULL::numeric";
  const agedValue = openValueExpr
    ? "COALESCE(SUM(" + openValueExpr + ") FILTER (WHERE " + aged + "), 0)"
    : "NULL::numeric";
  return (
    "COUNT(*)::int as overdue_count, " +
    "COUNT(*) FILTER (WHERE " +
    past +
    ")::int as past_promise, " +
    "COUNT(*) FILTER (WHERE " +
    aged +
    ")::int as aged_no_due, " +
    pastValue +
    " as past_promise_value, " +
    agedValue +
    " as aged_no_due_value"
  );
}

function parsedIsoDay(value) {
  const t = isoDay(value);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(t) ? t : "";
}

/** America/New_York calendar day. Date clocks and timestamps convert; YYYY-MM-DD stays as-of. */
function lateOpenTodayIso(asOf) {
  if (asOf instanceof Date) return nyCalendarIso(asOf);
  const text = String(asOf == null ? "" : asOf).trim();
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text)) return text;
  if (!text) return nyCalendarIso();
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? "" : nyCalendarIso(d);
}

function addIsoDays(iso, days) {
  const parts = parsedIsoDay(iso).split("-");
  if (parts.length !== 3) return "";
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

/**
 * JS mirror of pastDuePredicateSql / agedMissingDuePredicateSql / stillDue (open $ > 0).
 * Used so Overview, Late Inbound, and tests classify the same fixture rows.
 */
export function classifyLateOpenRow(row, asOf, agedDays) {
  const open = Number(row && row.openValue);
  if (!(open > 0)) return null;
  const today = lateOpenTodayIso(asOf);
  if (!today) return null;
  const due = parsedIsoDay(row.dueDate || row.reqDate || row.estDel);
  const poDate = parsedIsoDay(row.poDate);
  const aged = Number(agedDays) || AGED_OPEN_DAYS;
  if (due) return due < today ? "past_promise" : null;
  if (!poDate) return null;
  const cutoff = addIsoDays(today, -aged);
  return cutoff && poDate <= cutoff ? "aged_no_due" : null;
}

export function summarizeLateOpenSplit(rows, asOf, agedDays) {
  let pastPromisePos = 0;
  let agedNoDuePos = 0;
  let pastPromiseValue = 0;
  let agedNoDueValue = 0;
  const list = rows || [];
  for (let i = 0; i < list.length; i++) {
    const kind = classifyLateOpenRow(list[i], asOf, agedDays);
    const open = Number(list[i].openValue) || 0;
    if (kind === "past_promise") {
      pastPromisePos += 1;
      pastPromiseValue += open;
    } else if (kind === "aged_no_due") {
      agedNoDuePos += 1;
      agedNoDueValue += open;
    }
  }
  return {
    overdueOpenPos: pastPromisePos + agedNoDuePos,
    pastPromisePos: pastPromisePos,
    agedNoDuePos: agedNoDuePos,
    pastPromiseValue: pastPromiseValue,
    agedNoDueValue: agedNoDueValue,
  };
}

export const RECENT_RECEIPT_DAYS = 14;
export const TOP_VENDORS = 5;
export const MONTHLY_MONTHS = 12;

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function purchasingKpiWindow(year, month, now = new Date()) {
  if (month) {
    const w = ytdLytdWindow(year, month, now);
    return { ...w, kpiLabel: "MTD" };
  }
  if (year) {
    const w = ytdLytdWindow(year, null, now);
    return { ...w, kpiLabel: "YTD" };
  }
  const asOf = ytdLytdWindow(null, null, now);
  const parts = asOf.ytdEnd.split("-");
  const currentMonth = parseInt(parts[1], 10);
  const w = ytdLytdWindow(null, currentMonth, now);
  return { ...w, kpiLabel: "MTD" };
}

/** Vendors table / export headers follow the same MTD vs YTD label as Overview KPIs. */
export function vendorRollupPeriodLabels(kpiLabel) {
  const label = String(kpiLabel || "MTD");
  return {
    kpiLabel: label,
    orderedHeader: "Ordered " + label,
    receivedHeader: "Received " + label,
    receivedTooltip: "Received " + label + ", by receipt date",
  };
}

/** Card + drill-through share this window so MTD/YTD cannot drift. */
export function purchasingKpiBounds(q, now = new Date()) {
  if (q && q.kpiStart && q.kpiEnd) {
    return { start: q.kpiStart, end: q.kpiEnd, label: q.kpiLabel || "MTD" };
  }
  const w = purchasingKpiWindow(q && q.year, q && q.month, now);
  return { start: w.ytdStart, end: w.ytdEnd, label: w.kpiLabel };
}

export function purchasingPeriodBounds(q, period, now = new Date()) {
  const raw = String(period || (q && q.period) || "").trim().toLowerCase();
  if (raw === "mtd") {
    const live = purchasingKpiWindow(null, null, now);
    const month = (q && q.month) || parseInt(live.ytdStart.slice(5, 7), 10);
    const w = purchasingKpiWindow(q && q.year, month, now);
    return { start: w.ytdStart, end: w.ytdEnd, label: "MTD" };
  }
  if (raw === "ytd") {
    const year = (q && q.year) || ytdLytdWindow(null, null, now).compareYear;
    const w = purchasingKpiWindow(year, null, now);
    return { start: w.ytdStart, end: w.ytdEnd, label: "YTD" };
  }
  return purchasingKpiBounds(q, now);
}

/**
 * Ordered $ card and Ordered $ drill-through: PO date, KPI window,
 * no open-status filter, same tenant / branch / vendor / buyer / warehouse.
 */
export function purchasingOrderedScope(q, now = new Date()) {
  const bounds = purchasingKpiBounds(q, now);
  return {
    start: bounds.start,
    end: bounds.end,
    label: bounds.label,
    dateField: "poDate",
    openOnly: false,
    branch: (q && q.branch) || null,
    vendor: (q && q.vendor) || null,
    buyer: (q && q.buyer) || null,
    warehouse: (q && q.warehouse) || null,
    companyTag: (q && q.companyTag) || null,
  };
}

export function sqlBetweenDates(expr, startIndex) {
  return expr + " BETWEEN $" + startIndex + "::date AND $" + (startIndex + 1) + "::date";
}

export function applyPurchasingOrderedScope(rows, scope) {
  const start = String((scope && scope.start) || "");
  const end = String((scope && scope.end) || "");
  const branch = scope && scope.branch;
  const vendor = scope && scope.vendor ? String(scope.vendor).toLowerCase() : null;
  const buyer = scope && scope.buyer ? String(scope.buyer).toLowerCase() : null;
  const warehouse = scope && scope.warehouse ? String(scope.warehouse).toLowerCase() : null;
  const companyTag = scope && scope.companyTag;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const d = isoDay(row.poDate || row.po_date);
    if (!d || d < start || d > end) continue;
    if (branch && text(row.branch, "Unknown") !== branch) continue;
    if (vendor) {
      const name = text(row.vendor, "").toLowerCase();
      const num = text(row.vendorNum || row.vendor_num, "").toLowerCase();
      if (name !== vendor && num !== vendor) continue;
    }
    if (buyer && text(row.buyer).toLowerCase() !== buyer) continue;
    if (warehouse && text(row.whse || row.warehouse, "Unknown").toLowerCase() !== warehouse) continue;
    const tags = scope && Array.isArray(scope.tenantTags) && scope.tenantTags.length
      ? scope.tenantTags
      : companyTag
        ? [companyTag]
        : [];
    if (tags.length) {
      const rowTag = String(row.companyTag || row.tenant_id || "").trim().toLowerCase();
      let allowed = false;
      for (let t = 0; t < tags.length; t++) {
        if (String(tags[t] || "").trim().toLowerCase() === rowTag) {
          allowed = true;
          break;
        }
      }
      if (!allowed) continue;
    }
    out.push(row);
  }
  return out;
}

export function summarizePurchasingRows(rows, amountKey) {
  const key = amountKey || "totalValue";
  const pos = {};
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    total += num(rows[i][key]);
    const po = text(rows[i].poNum || rows[i].po_num);
    if (po) pos[po] = true;
  }
  return {
    total: total,
    lineCount: rows.length,
    poCount: Object.keys(pos).length,
  };
}

export function parsePurchasingQuery(request, scope = null, now = new Date()) {
  const base = parseYearMonth(request, now, scope);
  const { searchParams } = new URL(request.url);
  const yearInUrl = Boolean(emptyToNull(searchParams.get("year")));
  const kpi = purchasingKpiWindow(base.year, base.month, now);
  const qRaw = (searchParams.get("q") || "").trim();
  return {
    startDate: base.startDate,
    endDate: base.endDate,
    salesman: base.salesman,
    branch: base.branch,
    year: base.year,
    month: base.month,
    yearInUrl: yearInUrl,
    kpiStart: kpi.ytdStart,
    kpiEnd: kpi.ytdEnd,
    prevStart: kpi.lytdStart,
    prevEnd: kpi.lytdEnd,
    vsLabel: kpi.vsLabel,
    kpiLabel: kpi.kpiLabel,
    period: emptyToNull(searchParams.get("period")),
    vendor: emptyToNull(searchParams.get("vendor")),
    buyer: emptyToNull(searchParams.get("buyer")),
    warehouse: emptyToNull(searchParams.get("warehouse") || searchParams.get("whse")),
    q: qRaw ? qRaw : null,
    sort: emptyToNull(searchParams.get("sort")),
    po: emptyToNull(searchParams.get("po")),
  };
}

export function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function numOrNull(value: unknown) {
  if (value == null || value === "") return null as number | null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function text(value: unknown, fallback = "") {
  const t = String(value == null ? "" : value).trim();
  return t || fallback;
}

export function isoDay(value: unknown) {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}/.test(t)) return t.slice(0, 10);
  return t;
}

export function uniqueSorted(values: string[]) {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = String(values[i] || "").trim();
    if (v && out.indexOf(v) < 0) out.push(v);
  }
  out.sort();
  return out;
}

export function labels(rows: any[], key: string) {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = String(rows[i][key] || "").trim();
    if (label && out.indexOf(label) < 0) out.push(label);
  }
  return out;
}

export function clampRate(part: number, whole: number) {
  if (!(whole > 0)) return null as number | null;
  const r = part / whole;
  if (r < 0) return 0;
  if (r > 1) return 1;
  return r;
}

export function pctLabel(rate: number | null) {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return (rate * 100).toFixed(1) + "%";
}

export function trendLabel(current: number | null, previous: number | null, vsLabel: string) {
  if (current == null || previous == null || !(previous > 0)) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: (rounded >= 0 ? "+" : "") + rounded + "% vs " + vsLabel,
    up: rounded >= 0,
  };
}

const OPEN_SORT = [
  "po_num",
  "vendor",
  "buyer",
  "branch",
  "whse",
  "po_date",
  "total_value",
  "open_value",
  "status",
  "age_days",
];

export function openSortKey(raw: string | null) {
  const t = String(raw || "").trim().toLowerCase();
  if (t && OPEN_SORT.indexOf(t) >= 0) return t;
  return "open_value";
}

export function openSortDir(raw: string | null) {
  const t = String(raw || "").trim().toLowerCase();
  if (t.indexOf("asc") >= 0) return "ASC";
  return "DESC";
}
