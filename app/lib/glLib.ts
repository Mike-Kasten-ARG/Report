import { getSql } from "./db";
import { yoyYearWindow } from "./years";
import type { GlLoadScope } from "./glScope";
import { runtimeCacheGetOrLoad, runtimeCacheKey } from "./runtimeCache";

// Coder 2 (GL Budgets): after import / budget-settings writes, call
// auditGlBudgetsImport / auditGlBudgetSettingsSave from app/lib/audit.
// Do not INSERT into audit_events directly. See app/lib/audit/hooks.ts.

export type GlReport = "Income Statement" | "Balance Sheet" | "all";

export type GlPeriod = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupDesc: string;
  reports: string;
  statement: "IS" | "BS" | "Other";
  fiscalYear: string;
  period: number;
  endDate: string;
  endBal: number;
  amount: number;
  /** Inform GL suffix — matches sidebar branch when the ledger is branch-cut. */
  branch?: string;
};

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

export function parseGlQuery(request: Request) {
  const { searchParams } = new URL(request.url);
  const yearRaw = searchParams.get("year");
  const yearParsed = yearRaw ? parseInt(yearRaw, 10) : NaN;
  const year =
    Number.isInteger(yearParsed) && yearParsed >= 1900 && yearParsed <= 2100 ? yearParsed : null;
  const monthRaw = searchParams.get("month");
  const monthParsed = monthRaw ? parseInt(monthRaw, 10) : NaN;
  const month =
    Number.isInteger(monthParsed) && monthParsed >= 1 && monthParsed <= 12 ? monthParsed : null;
  const reportRaw = emptyToNull(searchParams.get("report"));
  const report: GlReport =
    reportRaw === "Income Statement" || reportRaw === "Balance Sheet" ? reportRaw : "all";
  return {
    year: year,
    month: month,
    report: report,
    groups: parseGroupList(searchParams),
    item: emptyToNull(searchParams.get("item")),
    branch: emptyToNull(searchParams.get("branch")),
  };
}

export function parseGroupList(searchParams: URLSearchParams) {
  const out: string[] = [];
  const all = searchParams.getAll("group");
  for (let i = 0; i < all.length; i++) {
    const chunks = String(all[i] || "").split(",");
    for (let j = 0; j < chunks.length; j++) {
      const t = chunks[j].trim();
      if (t && t !== "all" && out.indexOf(t) < 0) out.push(t);
    }
  }
  return out;
}

export function matchesGroups(groupCode: string, selected: string[]) {
  if (!selected.length) return true;
  return selected.indexOf(groupCode) >= 0;
}

export function parseGlMoney(value: unknown) {
  let text = String(value == null ? "" : value).trim();
  if (!text) return 0;
  const paren = text.charAt(0) === "(" && text.charAt(text.length - 1) === ")";
  if (paren) text = text.slice(1, -1);
  text = text.replace(/[$,\s]/g, "");
  const n = Number(text);
  if (!Number.isFinite(n)) return 0;
  return paren ? -n : n;
}

/** Keep SQL NULL / blank period columns as null so they do not unpack as a present $0. */
export function parseGlPeriodBalance(value: unknown): number | null {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return parseGlMoney(value);
}

export function parseGlDate(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return null;
  if (/^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}/.test(text)) {
    const parts = text.replace(/\//g, "-").slice(0, 10).split("-");
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (y && m) return isoDate(y, m, d || 1);
  }
  const mdy = text.match(/^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{2,4})/);
  if (mdy) {
    let y = parseInt(mdy[3], 10);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    return isoDate(y, parseInt(mdy[1], 10), parseInt(mdy[2], 10));
  }
  const named = text.match(/([A-Za-z]+)\s+([0-9]{1,2}),?\s+([0-9]{4})/);
  if (named) {
    const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
    const mi = months.indexOf(named[1].toLowerCase());
    if (mi >= 0) return isoDate(parseInt(named[3], 10), mi + 1, parseInt(named[2], 10));
  }
  return null;
}

function pad2(n: number) {
  return n < 10 ? "0" + n : String(n);
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDate(year: number, month: number, day: number) {
  const max = daysInMonth(year, month);
  const d = day > max ? max : day < 1 ? 1 : day;
  return year + "-" + pad2(month) + "-" + pad2(d);
}

export function fiscalYearNum(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return 0;
  const m4 = text.match(/[0-9]{4}/);
  if (m4) return parseInt(m4[0], 10);
  const m2 = text.match(/(^|[^0-9])([0-9]{2})([^0-9]|$)/);
  if (m2) {
    const n = parseInt(m2[2], 10);
    return n >= 70 ? 1900 + n : 2000 + n;
  }
  if (/^[0-9]{2}$/.test(text)) {
    const n = parseInt(text, 10);
    return n >= 70 ? 1900 + n : 2000 + n;
  }
  return 0;
}

const CPG_BF_IS_CODES = [
  "REV",
  "REVENUE",
  "COS",
  "OPE",
  "GAE",
  "VEHEXP",
  "OI",
  "OIE",
  "OE",
  "LABEXP",
  "TAX",
  "FREIGHT",
  "INS",
  "MARKET",
  "OIOE",
];
const CPG_BF_BS_CODES = ["CURASTS", "CURLIA", "LTLIA", "SE", "FIXASTS", "OTHASTS", "SALES TAX"];

function reportText(reports: string) {
  return String(reports || "").toUpperCase();
}

function isTrialBalanceLabel(reports: string) {
  return reportText(reports).indexOf("TRIAL BALANCE") >= 0;
}

function isBudgetLabel(reports: string) {
  return reportText(reports).indexOf("BUDGET") >= 0;
}

function isIncomeStatementLabel(reports: string) {
  const r = reportText(reports);
  return (
    r.indexOf("INCOME") >= 0 ||
    r.trim() === "IS" ||
    r.indexOf("P&L") >= 0 ||
    r.indexOf("P AND L") >= 0 ||
    r.indexOf("P & L") >= 0 ||
    r.indexOf("PROFIT AND LOSS") >= 0 ||
    r.indexOf("PROFIT & LOSS") >= 0
  );
}

function isBalanceSheetLabel(reports: string) {
  if (isTrialBalanceLabel(reports)) return false;
  const r = reportText(reports);
  return r.indexOf("BALANCE") >= 0 || r.trim() === "BS" || r.indexOf("SHEET") >= 0;
}

/** IS/BS first (0), other labels (1), trial-balance and budget last (2). */
export function reportLabelRank(reports: string): number {
  const text = String(reports || "").trim();
  if (isTrialBalanceLabel(text) || isBudgetLabel(text)) return 2;
  if (isIncomeStatementLabel(text) || isBalanceSheetLabel(text)) return 0;
  return 1;
}

/** Same pick as DISTINCT ON … ORDER BY rank, LENGTH(TRIM(reports)), TRIM(reports). */
export function pickPreferredReport(labels: string[]): string {
  let best = "";
  let bestTrim = "";
  let bestRank = 99;
  let bestLen = 0;
  let found = false;
  for (let i = 0; i < labels.length; i++) {
    const label = String(labels[i] == null ? "" : labels[i]);
    const trimmed = label.trim();
    if (!trimmed) continue;
    const rank = reportLabelRank(trimmed);
    const len = trimmed.length;
    const better =
      !found ||
      rank < bestRank ||
      (rank === bestRank && (len < bestLen || (len === bestLen && trimmed < bestTrim)));
    if (better) {
      found = true;
      best = label;
      bestTrim = trimmed;
      bestRank = rank;
      bestLen = len;
    }
  }
  return best;
}

export function statementOfPreferred(labels: string[], groupCode?: string): "IS" | "BS" | "Other" {
  const picked = pickPreferredReport(labels);
  if (picked) return statementOf(picked, groupCode);
  return statementOf("", groupCode);
}

export function statementOf(reports: string, groupCode?: string): "IS" | "BS" | "Other" {
  const is = isIncomeStatementLabel(reports);
  const bs = isBalanceSheetLabel(reports);
  if (is && !bs) return "IS";
  if (bs && !is) return "BS";
  if (is) return "IS";
  if (bs) return "BS";
  const g = String(groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (g.indexOf("B ") === 0) return "BS";
  if (CPG_BF_BS_CODES.indexOf(g) >= 0) return "BS";
  const isCodes = [
    "PSI",
    "COS",
    "COGS",
    "DISC",
    "FRTIN",
    "FRTOUT",
    "PAYROLL",
    "SHI",
    "INS",
    "RENT",
    "TAXES",
    "TECH",
    "OFFICE",
    "MEALS",
    "BAD DEBT",
    "BANKCCFEE",
    "CHARITY",
  ].concat(CPG_BF_IS_CODES);
  if (isCodes.indexOf(g) >= 0) return "IS";
  return "Other";
}

const PERIOD_COLS = [
  "per01_end_bal",
  "per02_end_bal",
  "per03_end_bal",
  "per04_end_bal",
  "per05_end_bal",
  "per06_end_bal",
  "per07_end_bal",
  "per08_end_bal",
  "per09_end_bal",
  "per10_end_bal",
  "per11_end_bal",
  "per12_end_bal",
];

function periodEndDate(fiscal01: string | null, fiscalYear: string, period: number) {
  const parsed = parseGlDate(fiscal01);
  if (parsed) {
    const y = parseInt(parsed.slice(0, 4), 10);
    const m = parseInt(parsed.slice(5, 7), 10);
    let month = m + (period - 1);
    let year = y;
    while (month > 12) {
      month -= 12;
      year += 1;
    }
    return isoDate(year, month, daysInMonth(year, month));
  }
  const y = fiscalYearNum(fiscalYear);
  if (!y) return "";
  return isoDate(y, period, daysInMonth(y, period));
}

export function glYearPair(selectedYear: number | null, available: number[]) {
  const yoy = yoyYearWindow();
  let latest = selectedYear || yoy.currentYear;
  if (!selectedYear && available.length) {
    let max = available[0];
    for (let i = 1; i < available.length; i++) if (available[i] > max) max = available[i];
    latest = max;
  }
  const prior = latest - 1;
  return { latest: latest, prior: prior, years: [String(prior), String(latest)] };
}

/** One nte_glb account-year row before it is unpacked into 12 GlPeriod records. */
export type GlBalanceSourceRow = {
  tenantId: string;
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupDesc: string;
  reports: string;
  fiscalYear: string;
  fiscal01: string | null;
  suf: string;
  bals: Array<number | null>;
};

/**
 * Inform's IS group is a statement catch-all. The warehouse loads every P&L
 * account twice: once with its real group (REV, COS, LABEXP, …) and once with
 * group=IS, same tenant/account/suffix/year/amounts. Summing both doubles IS.
 */
export function isGlCatchAllGroup(code: string) {
  const g = String(code || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  return g === "IS" || g === "INCOME SUMMARY";
}

export function glBalanceIdentityKey(row: {
  tenantId?: string | null;
  glNum?: string | null;
  suf?: string | null;
  fiscalYear?: string | null;
}) {
  return [
    String(row.tenantId || "").trim().toLowerCase(),
    String(row.glNum || "").trim(),
    String(row.suf || "").trim(),
    String(row.fiscalYear || "").trim(),
  ].join("|");
}

/**
 * Collapse warehouse duplicates of the same tenant + account + suffix + year.
 * Drops the IS catch-all copy when a specific group exists. Exact same-group
 * repeats keep one row. Different non-IS groups on that key are kept — they
 * are not hidden just because the amounts happen to match.
 */
export function dedupeGlBalanceRows<T extends {
  tenantId?: string | null;
  glNum?: string | null;
  groupCode?: string | null;
  suf?: string | null;
  fiscalYear?: string | null;
}>(rows: T[]): T[] {
  const buckets: Record<string, T[]> = {};
  const order: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const key = glBalanceIdentityKey(rows[i]);
    if (!buckets[key]) {
      buckets[key] = [];
      order.push(key);
    }
    buckets[key].push(rows[i]);
  }
  const out: T[] = [];
  for (let i = 0; i < order.length; i++) {
    const list = buckets[order[i]];
    const specific: T[] = [];
    for (let j = 0; j < list.length; j++) {
      if (!isGlCatchAllGroup(String(list[j].groupCode || ""))) specific.push(list[j]);
    }
    const candidates = specific.length ? specific : list;
    const seenGroup: Record<string, boolean> = {};
    for (let j = 0; j < candidates.length; j++) {
      const group = String(candidates[j].groupCode || "")
        .trim()
        .toUpperCase();
      if (seenGroup[group]) continue;
      seenGroup[group] = true;
      out.push(candidates[j]);
    }
  }
  return out;
}

function sourceFromSqlRow(row: Record<string, unknown>): GlBalanceSourceRow {
  const bals: Array<number | null> = [];
  for (let p = 0; p < PERIOD_COLS.length; p++) {
    bals.push(parseGlPeriodBalance(row[PERIOD_COLS[p]]));
  }
  return {
    tenantId: String(row.tenant_id || "").trim(),
    glNum: String(row.gl_num || ""),
    glDesc: String(row.gl_desc || ""),
    groupCode: String(row.group_code || "Unknown"),
    groupDesc: String(row.group_desc || "Unknown"),
    reports: String(row.reports || ""),
    fiscalYear: String(row.fiscal_year || ""),
    fiscal01: row.fiscal01 == null ? null : String(row.fiscal01),
    suf: String(row.suf || ""),
    bals: bals,
  };
}

export function unpackGlBalanceRows(rows: GlBalanceSourceRow[]): { unfiltered: GlPeriod[]; available: number[] } {
  const available: number[] = [];
  const unfiltered: GlPeriod[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const statement = statementOf(row.reports, row.groupCode);
    const bals = row.bals;
    const fiscalYear = row.fiscalYear;
    const fiscal01 = row.fiscal01;
    const yearNum = fiscalYearNum(fiscalYear);
    if (yearNum && available.indexOf(yearNum) < 0) available.push(yearNum);
    for (let p = 0; p < 12; p++) {
      const raw = bals[p];
      // Catch-all Income Summary: a NULL/blank mid-year column is absent, not $0.
      if (isGlCatchAllGroup(row.groupCode) && raw == null) continue;
      const endBal = raw == null ? 0 : raw;
      const prevRaw = p === 0 ? 0 : bals[p - 1];
      const prev = prevRaw == null ? 0 : prevRaw;
      const amount = statement === "BS" ? endBal : endBal - prev;
      const endDate = periodEndDate(fiscal01, fiscalYear, p + 1);
      const dateYear = endDate ? parseInt(endDate.slice(0, 4), 10) : 0;
      if (dateYear && available.indexOf(dateYear) < 0) available.push(dateYear);
      const groupCode = row.groupCode || "Unknown";
      unfiltered.push({
        glNum: row.glNum || "",
        glDesc: row.glDesc || "",
        groupCode: groupCode,
        groupDesc: row.groupDesc || "Unknown",
        reports: row.reports || "",
        statement: statement,
        fiscalYear: fiscalYear,
        period: p + 1,
        endDate: endDate,
        endBal: presentAmount(endBal, groupCode, statement),
        amount: presentAmount(amount, groupCode, statement),
        branch: row.suf || "",
      });
    }
  }
  return { unfiltered: unfiltered, available: available };
}

export function periodsFromGlBalanceRows(
  rows: GlBalanceSourceRow[],
  year: number | null,
  yearSpan = 2
) {
  const unpacked = unpackGlBalanceRows(dedupeGlBalanceRows(rows));
  const pair = glYearPair(year, unpacked.available);
  const span = yearSpan >= 2 ? yearSpan : 2;
  const minYear = pair.latest - (span - 1);
  const periods = unpacked.unfiltered.filter((row) => {
    const y = fiscalYearNum(row.fiscalYear) || (row.endDate ? parseInt(row.endDate.slice(0, 4), 10) : 0);
    if (!y) return true;
    return y >= minYear && y <= pair.latest;
  });
  periods.sort((a, b) => {
    if (a.endDate < b.endDate) return -1;
    if (a.endDate > b.endDate) return 1;
    return a.groupCode.localeCompare(b.groupCode);
  });
  return { periods: periods, pair: pair, available: unpacked.available };
}

export async function loadGlPeriods(year: number | null, yearSpan = 2, scope: GlLoadScope) {
  const tags = scope && Array.isArray(scope.tenantTags) ? scope.tenantTags.filter(Boolean) : [];
  if (!tags.length) {
    throw new Error("Tenant scope is empty");
  }
  const cacheKey = runtimeCacheKey(["gl-periods", scope.cacheKey, year == null ? "" : String(year), yearSpan]);
  return runtimeCacheGetOrLoad(cacheKey, function () {
    return loadGlPeriodsUncached(year, yearSpan, tags);
  });
}

async function loadGlPeriodsUncached(year: number | null, yearSpan: number, tags: string[]) {
  const sql = getSql();
  // Combined CPG+BF can exceed the historical 25,000-row cap. Per-tenant
  // equivalent: 25,000 * |tags|. Dedupe IS catch-all copies in JS after the load.
  const rowLimit = 25000 * Math.max(1, tags.length);
  const rows = await sql`
    SELECT
      NULLIF(TRIM(b.tenant_id::text), '') as tenant_id,
      NULLIF(TRIM(b.gl_num), '') as gl_num,
      COALESCE(NULLIF(TRIM(b."desc"), ''), '') as gl_desc,
      COALESCE(NULLIF(TRIM(b."group"), ''), 'Unknown') as group_code,
      COALESCE(NULLIF(TRIM(g."desc"), ''), NULLIF(TRIM(b."group"), ''), 'Unknown') as group_desc,
      COALESCE(NULLIF(TRIM(g.reports), ''), '') as reports,
      NULLIF(TRIM(b.fiscal_year), '') as fiscal_year,
      NULLIF(TRIM(b.fiscal01), '') as fiscal01,
      NULLIF(TRIM(b.suf), '') as suf,
      b.per01_end_bal, b.per02_end_bal, b.per03_end_bal, b.per04_end_bal,
      b.per05_end_bal, b.per06_end_bal, b.per07_end_bal, b.per08_end_bal,
      b.per09_end_bal, b.per10_end_bal, b.per11_end_bal, b.per12_end_bal
    FROM public.nte_glb b
    LEFT JOIN (
      -- Combined CPG+BF share codes (REV/COS/CURASTS). DISTINCT ON group_code
      -- alone lets one tenant's Balance Sheet label classify the other's P&L.
      SELECT DISTINCT ON (TRIM(tenant_id::text), LOWER(TRIM(group_code)))
        TRIM(tenant_id::text) as tenant_id,
        group_code,
        "desc",
        reports
      FROM public.nte_gl_group
      WHERE TRIM(tenant_id::text) = ANY(${tags}::text[])
      ORDER BY
        TRIM(tenant_id::text),
        LOWER(TRIM(group_code)),
        CASE
          WHEN reports ILIKE '%trial balance%' OR reports ILIKE '%budget%' THEN 2
          WHEN reports ILIKE '%income%'
            OR UPPER(TRIM(reports)) = 'IS'
            OR reports ILIKE '%P&L%'
            OR reports ILIKE '%P AND L%'
            OR reports ILIKE '%P & L%'
            OR reports ILIKE '%profit and loss%'
            OR reports ILIKE '%profit & loss%'
            OR (
              (reports ILIKE '%balance%' OR UPPER(TRIM(reports)) = 'BS' OR reports ILIKE '%sheet%')
              AND reports NOT ILIKE '%trial balance%'
            )
          THEN 0
          ELSE 1
        END,
        LENGTH(TRIM(reports)),
        TRIM(reports)
    ) g ON TRIM(g.tenant_id) = TRIM(b.tenant_id::text)
      AND LOWER(TRIM(g.group_code)) = LOWER(TRIM(b."group"))
      WHERE 1=1
        AND TRIM(b.tenant_id::text) = ANY(${tags}::text[])
      LIMIT ${rowLimit}
  `;

  const source: GlBalanceSourceRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    source.push(sourceFromSqlRow(rows[i] as Record<string, unknown>));
  }
  return periodsFromGlBalanceRows(source, year, yearSpan);
}

export function matchesReport(row: { statement: string }, report: GlReport) {
  if (report === "all") return true;
  if (report === "Income Statement") return row.statement === "IS";
  return row.statement === "BS";
}

export function selectedGroupLabel(selected: string[], allLabel?: string) {
  if (!selected.length) return allLabel || "All groups";
  if (selected.length === 1) return selected[0];
  if (selected.length === 2) return selected[0] + ", " + selected[1];
  return selected.length + " groups";
}

export function monthKey(endDate: string) {
  return endDate ? endDate.slice(0, 7) : "";
}

export function monthLabel(endDate: string) {
  if (!endDate || endDate.length < 7) return endDate;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const m = parseInt(endDate.slice(5, 7), 10);
  return months[m - 1] + " " + endDate.slice(0, 4);
}

export function uniqueSorted(values: string[]) {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v && out.indexOf(v) < 0) out.push(v);
  }
  out.sort();
  return out;
}

export function classifyGroup(code: string) {
  const c = String(code || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (c === "B CASH" || c === "CASH") return "cash";
  if (c === "B UNDEP" || c === "UNDEP") return "cash";
  if (c === "B AR" || c === "AR") return "ar";
  if (c === "B INV" || c === "INV" || c === "INVENTORY") return "inv";
  if (c === "B AP" || c === "AP") return "ap";
  if (c === "B OCA" || c === "OCA") return "oca";
  if (c === "B PPD EXP" || c === "PPD EXP" || c === "PPDEXP" || c === "B PPDEXP" || c === "OTHCURRAST") {
    return "oca";
  }
  if (c === "B MKT" || c === "MKT") return "mkt";
  if (c === "B CCP" || c === "CCP") return "ccp";
  if (c === "B CUSTDEP" || c === "CUSTDEP") return "custdep";
  if (c === "B PRLIAB" || c === "PRLIAB") return "prliab";
  if (c === "B TAXPAY" || c === "TAXPAY" || c === "SALES TAX") return "taxpay";
  if (c === "B OTHCURLI" || c === "OTHCURLI" || c === "OTHCURLIA") return "othcurli";
  if (c === "B RENTPAY" || c === "RENTPAY") return "rentpay";
  if (c === "B ACCREXP" || c === "ACCREXP") return "accrexp";
  if (c === "B NP" || c === "NP") return "np";
  if (c === "B PPE" || c === "PPE") return "ppe";
  if (c === "B OTHAST" || c === "OTHAST") return "othast";
  if (c === "B RE" || c === "RE") return "re";
  if (c === "B OPBALEQ" || c === "OPBALEQ") return "opbaleq";
  if (c === "B DISTRIB" || c === "DISTRIB") return "distrib";
  if (c === "B OWNDRW" || c === "OWNDRW") return "owndrw";
  if (c === "PSI" || c === "REV" || c === "REVENUE" || c === "SALES") return "sales";
  if (c === "SHI") return "sales_other";
  if (c === "COS" || c === "COGS" || c === "CGS") return "cos";
  if (c === "DISC") return "disc";
  if (c === "FRTIN") return "frtin";
  if (c === "FRTOUT" || c === "FREIGHT") return "frtout";
  if (c === "INV-SHR" || c === "INV SHR") return "inv_shr";
  if (c === "PAYROLL" || c === "LABEXP" || c === "PERS") return "opex";
  // CPG / BF / aa Inform codes — classify each tenant's own group, never map accounts.
  if (c === "CURASTS") return "curasts";
  if (c === "CURLIA") return "curlia";
  if (c === "LTLIA") return "ltlia";
  if (c === "SE") return "opbaleq";
  if (c === "FIXASTS") return "ppe";
  if (c === "OTHASTS") return "othast";
  if (c === "OPE" || c === "GAE" || c === "VEHEXP" || c === "TAX" || c === "OE") return "opex";
  if (c === "MARKET") return "opex";
  if (c === "INS") return "opex";
  if (c === "OI" || c === "OIE") return "oi";
  return "other";
}

export type NaturalSide = "debit" | "credit";

export function naturalBalance(groupCode: string, statement?: string): NaturalSide {
  const kind = classifyGroup(groupCode);
  const creditKinds = [
    "ap", "ccp", "custdep", "prliab", "taxpay", "othcurli", "rentpay", "accrexp", "np", "re", "opbaleq",
    "sales", "sales_other", "disc", "curlia", "ltlia", "oi",
  ];
  if (creditKinds.indexOf(kind) >= 0) return "credit";
  const c = String(groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");
  const creditNames = [
    "B ADDPIC", "ADDPIC", "B STDEBT", "STDEBT", "B TAXPAY", "TAXPAY",
    "B OTHCURLI", "OTHCURLI", "OTHCURLIA", "SFI", "OI", "OIE", "IS", "VEREBATE", "PCGD",
    "REV", "CURLIA", "LTLIA", "SE", "SALES TAX", "SALES",
  ];
  if (creditNames.indexOf(c) >= 0) return "credit";
  if (c.indexOf("B ") === 0) {
    if (c.indexOf("UNDEP") >= 0) return "debit";
    if (c.indexOf("PAY") >= 0 || c.indexOf("LIAB") >= 0 || c.indexOf("DEBT") >= 0) return "credit";
    if (c.indexOf("DEP") >= 0) return "credit";
  }
  if (statement === "IS" && (c.indexOf("SALES") >= 0 || c.indexOf("REVENUE") >= 0 || c.indexOf("INCOME") >= 0)) {
    return "credit";
  }
  return "debit";
}

export function presentAmount(stored: number, groupCode: string, statement?: string) {
  if (!stored) return 0;
  return naturalBalance(groupCode, statement) === "credit" ? -stored : stored;
}

export type BucketSums = {
  cash: number;
  ar: number;
  inv: number;
  oca: number;
  mkt: number;
  ap: number;
  ccp: number;
  custdep: number;
  prliab: number;
  taxpay: number;
  othcurli: number;
  rentpay: number;
  accrexp: number;
  sales: number;
  salesOther: number;
  disc: number;
  cos: number;
  frtin: number;
  opex: number;
  curasts: number;
  curlia: number;
  ltlia: number;
};

export type BucketKindSeen = Set<string>;

export function emptyBuckets(): BucketSums {
  return {
    cash: 0, ar: 0, inv: 0, oca: 0, mkt: 0, ap: 0, ccp: 0, custdep: 0, prliab: 0, taxpay: 0, othcurli: 0,
    rentpay: 0, accrexp: 0,
    sales: 0, salesOther: 0, disc: 0, cos: 0, frtin: 0, opex: 0,
    curasts: 0, curlia: 0, ltlia: 0,
  };
}

export function addBucket(
  b: BucketSums,
  code: string,
  amount: number,
  endBal: number,
  statement: string,
  seen?: BucketKindSeen
) {
  const kind = classifyGroup(code);
  if (seen) seen.add(kind);
  const bsVal = statement === "BS" ? endBal : amount;
  const isVal = statement === "IS" ? amount : 0;
  if (kind === "cash") b.cash += bsVal;
  else if (kind === "ar") b.ar += bsVal;
  else if (kind === "inv") b.inv += bsVal;
  else if (kind === "oca") b.oca += bsVal;
  else if (kind === "mkt") b.mkt += bsVal;
  else if (kind === "ap") b.ap += bsVal;
  else if (kind === "ccp") b.ccp += bsVal;
  else if (kind === "custdep") b.custdep += bsVal;
  else if (kind === "prliab") b.prliab += bsVal;
  else if (kind === "taxpay") b.taxpay += bsVal;
  else if (kind === "othcurli") b.othcurli += bsVal;
  else if (kind === "rentpay") b.rentpay += bsVal;
  else if (kind === "accrexp") b.accrexp += bsVal;
  else if (kind === "sales") b.sales += isVal;
  else if (kind === "sales_other") b.salesOther += isVal;
  else if (kind === "disc") b.disc += isVal;
  else if (kind === "cos") b.cos += isVal;
  else if (kind === "frtin") b.frtin += isVal;
  else if (kind === "opex") b.opex += isVal;
  else if (kind === "curasts") b.curasts += bsVal;
  else if (kind === "curlia") b.curlia += bsVal;
  else if (kind === "ltlia") b.ltlia += bsVal;
}

export function currentAssets(b: BucketSums) {
  return b.cash + b.ar + b.inv + b.oca + b.mkt + b.curasts;
}

/** Same current-liability groups the default BS layout maps onto total current liabilities. */
export const CURRENT_LIABILITY_GROUPS = [
  "B AP", "AP",
  "B CCP", "CCP",
  "B CUSTDEP", "CUSTDEP",
  "B PRLIAB", "PRLIAB",
  "B TAXPAY", "TAXPAY", "SALES TAX",
  "B ACCREXP", "ACCREXP",
  "B RENTPAY", "RENTPAY",
  "B OTHCURLI", "OTHCURLI", "OTHCURLIA",
  "CURLIA",
];

const CURRENT_LIABILITY_KINDS = [
  "ap", "ccp", "custdep", "prliab", "taxpay", "accrexp", "rentpay", "othcurli", "curlia",
];

export function isCurrentLiabilityGroup(code: string) {
  const c = String(code || "").trim().toUpperCase().replace(/\s+/g, " ");
  return CURRENT_LIABILITY_GROUPS.indexOf(c) >= 0;
}

const CURRENT_ASSET_KINDS = ["cash", "ar", "inv", "oca", "mkt", "curasts"];

/** Which ratio-feed columns a classified group belongs in. Same sets as currentAssets / currentLiabilities. */
export function ratioFeedMarks(kind: string) {
  const k = String(kind || "");
  const inventory = k === "inv";
  const currentAssets = CURRENT_ASSET_KINDS.indexOf(k) >= 0;
  return {
    cash: k === "cash",
    currentAssets: currentAssets,
    currentAssetsExInv: currentAssets && !inventory,
    currentLiabilities: CURRENT_LIABILITY_KINDS.indexOf(k) >= 0,
    inventory: inventory,
  };
}

export function currentLiabilities(b: BucketSums) {
  return b.ap + b.ccp + b.custdep + b.prliab + b.taxpay + b.accrexp + b.rentpay + b.othcurli + b.curlia;
}

export function netSales(b: BucketSums) {
  return b.sales + b.salesOther + b.disc;
}

export function cosCost(b: BucketSums) {
  return b.cos + b.frtin;
}

export function grossProfit(b: BucketSums) {
  return netSales(b) - (b.cos + b.frtin);
}

export function ratioSafe(num: number, den: number) {
  if (!den) return null;
  return num / den;
}

function seenHas(seen: BucketKindSeen | undefined, kind: string) {
  if (!seen) return true;
  return seen.has(kind);
}

/**
 * Split-account ratios (quick, cash, turns, DIO/DSO/DPO/CCC, GMROI, inv/sales)
 * need cash/AR/inventory/AP group codes. CPG/BF only have CURASTS/CURLIA/REV/COS
 * — those ratios are null ('insufficient data'), never a fake 0.
 */
export function computeWholesaleRatios(b: BucketSums, ytdMonths: number, seen?: BucketKindSeen) {
  const months = ytdMonths > 0 ? ytdMonths : 12;
  const annualize = 12 / months;
  const ca = currentAssets(b);
  const cl = currentLiabilities(b);
  const sales = netSales(b);
  const cogs = cosCost(b);
  const gp = grossProfit(b);
  const salesAnn = sales * annualize;
  const cogsAnn = cogs * annualize;
  const hasCash = seenHas(seen, "cash");
  const hasAr = seenHas(seen, "ar");
  const hasInv = seenHas(seen, "inv");
  const hasAp = seenHas(seen, "ap");
  const hasSales = seenHas(seen, "sales") || seenHas(seen, "sales_other") || seenHas(seen, "disc");
  const hasCl = cl !== 0 || CURRENT_LIABILITY_KINDS.some(function (kind) {
    return seenHas(seen, kind);
  });
  const hasCa = ca !== 0 || seenHas(seen, "cash") || seenHas(seen, "ar") || seenHas(seen, "inv") ||
    seenHas(seen, "oca") || seenHas(seen, "mkt") || seenHas(seen, "curasts");
  const invTurn = hasInv ? ratioSafe(cogsAnn, b.inv) : null;
  const dio = invTurn ? 365 / invTurn : null;
  const dso = hasAr && hasSales && salesAnn ? (b.ar / salesAnn) * 365 : null;
  const dpo = hasAp && cogsAnn ? (b.ap / cogsAnn) * 365 : null;
  const gmPct = hasSales ? ratioSafe(gp, sales) : null;
  const canQuick = hasCl && (hasCash || hasAr || seenHas(seen, "oca") || seenHas(seen, "mkt")) && hasInv;
  return {
    cash: hasCash ? b.cash : null,
    ar: hasAr ? b.ar : null,
    inventory: hasInv ? b.inv : null,
    ap: hasAp ? b.ap : null,
    currentAssets: hasCa ? ca : null,
    currentAssetsExInv: hasCa && hasInv ? ca - b.inv : null,
    currentLiabilities: hasCl ? cl : null,
    workingCapital: hasCa && hasCl ? ca - cl : null,
    netSales: hasSales ? sales : null,
    cos: seenHas(seen, "cos") || seenHas(seen, "frtin") ? cogs : null,
    grossProfit: hasSales ? gp : null,
    grossMarginPct: gmPct,
    currentRatio: hasCa && hasCl ? ratioSafe(ca, cl) : null,
    quickRatio: canQuick ? ratioSafe(ca - b.inv, cl) : null,
    cashRatio: hasCash && hasCl ? ratioSafe(b.cash, cl) : null,
    inventoryTurnover: invTurn,
    dio: dio,
    dso: dso,
    dpo: dpo,
    ccc: dio != null && dso != null && dpo != null ? dio + dso - dpo : null,
    gmroi: hasInv && hasSales ? ratioSafe(gp, b.inv) : null,
    inventoryToSales: hasInv && hasSales ? ratioSafe(b.inv, salesAnn) : null,
    ytdMonths: months,
  };
}

export function periodsForCombinedView(periods: GlPeriod[], mode: "combined" | "single" | undefined): GlPeriod[] {
  if (mode !== "combined") return periods;
  return sumGlPeriodsByAccount(periods);
}

export function sumGlPeriodsByAccount(periods: GlPeriod[]): GlPeriod[] {
  const map: Record<string, GlPeriod> = {};
  const order: string[] = [];
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    // Include groupCode: CPG/BF reuse GL numbers (60280000 COS vs LABEXP,
    // 63000000 OPE vs FREIGHT). Collapsing by account alone dumped BF
    // payroll into COGS and CPG freight-out into combined GP.
    const key = [
      row.glNum,
      row.groupCode || "",
      row.fiscalYear,
      String(row.period),
      row.endDate || "",
      row.branch || "",
    ].join("|");
    const hit = map[key];
    if (!hit) {
      map[key] = {
        glNum: row.glNum,
        glDesc: row.glDesc,
        groupCode: row.groupCode,
        groupDesc: row.groupDesc,
        reports: row.reports,
        statement: row.statement,
        fiscalYear: row.fiscalYear,
        period: row.period,
        endDate: row.endDate,
        endBal: row.endBal,
        amount: row.amount,
        branch: row.branch,
      };
      order.push(key);
      continue;
    }
    hit.amount += row.amount;
    hit.endBal += row.endBal;
    if (!hit.glDesc && row.glDesc) hit.glDesc = row.glDesc;
    if (!hit.groupCode && row.groupCode) hit.groupCode = row.groupCode;
  }
  const out: GlPeriod[] = [];
  for (let i = 0; i < order.length; i++) out.push(map[order[i]]);
  return out;
}

export function lastNMonths(keys: string[], n: number) {
  const sorted = keys.slice().sort();
  return sorted.slice(Math.max(0, sorted.length - n));
}

export function pctChange(curr: number, prev: number) {
  if (!prev) return curr ? 1 : 0;
  return (curr - prev) / Math.abs(prev);
}
