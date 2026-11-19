import { COLLECTIONS_AGING_TODAY_SQL, daysPastDueOnNyCalendar } from "./collections/aging";
import { logMaskedSetupError, PUBLIC_SETUP_MESSAGE } from "./auth/setupHttpCopy";
import { isTodoOrPermissionSetup } from "./http/curatedRouteError";
import { shouldJoinInvoiceHForAr } from "./executiveOverviewMode";

export const OPEN_AR_UNAVAILABLE = "Open AR is unavailable.";

/**
 * Canonical open-AR overdue rule for Morning Brief, AR Open, and collections.
 *
 * Overdue iff the warehouse due date parses and is strictly before America/New_York
 * today (same aging buckets as AR Open). Invoice-age buckets use invoice_date.
 *
 * Date formats match AR Open / loadArDrilldown — including YYYYMMDD and
 * MM-DD-YYYY that Inform dumps. Morning Brief used to omit those and report $0.
 * Neon tagged SQL cannot bind COLLECTIONS_AGING_TODAY_SQL — inline the same text.
 */

export const OPEN_AR_DATE_FORMATS = [
  "YYYY-M-D or YYYY/M/D",
  "MM/DD/YYYY",
  "MM/DD/YY",
  "MM-DD-YYYY",
  "YYYYMMDD",
] as const;

export const OPEN_AR_OVERDUE_RULE = "due_date IS NOT NULL AND due_date < " + COLLECTIONS_AGING_TODAY_SQL;

/** Unique SQL markers both Brief and AR Open must keep. */
export const OPEN_AR_DATE_SQL_MARKERS = [
  "to_date(substring(TRIM(",
  "'MM/DD/YYYY')",
  "'MM/DD/YY')",
  "'MM-DD-YYYY'",
  "'YYYYMMDD'",
  OPEN_AR_OVERDUE_RULE,
];

export function warehouseDateSql(columnExpr: string): string {
  const col = String(columnExpr || "").trim();
  return (
    "CASE " +
    "WHEN NULLIF(TRIM(" +
    col +
    "), '') IS NULL THEN NULL " +
    "WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(" +
    col +
    ")::timestamp::date " +
    "WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY') " +
    "WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY') " +
    "WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY') " +
    "WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{8}'), 'YYYYMMDD') " +
    "ELSE NULL END"
  );
}

export const OPEN_AR_DUE_DATE_SQL = warehouseDateSql("ar.due_date");
export const OPEN_AR_INVOICE_DATE_SQL = warehouseDateSql("ar.invoice_date");

export type OpenArInvoice = {
  balance?: unknown;
  dueDate?: unknown;
  overdue?: unknown;
};

export type OpenArOverdueSummary = {
  ready: true;
  ar: number;
  arOverdue: number;
  /** Ratio 0–1 (Morning Brief / exceptions). */
  arOverduePct: number;
  /** Points 0–100 (AR Open KPI). */
  overduePctPoints: number;
  invoices: number;
  overdueInvoices: number;
  error: null;
};

export type OpenArOverdueUnavailable = {
  ready: false;
  ar: null;
  arOverdue: null;
  arOverduePct: null;
  overduePctPoints: null;
  invoices: null;
  overdueInvoices: null;
  error: string | null;
};

export type OpenArPosition = OpenArOverdueSummary | OpenArOverdueUnavailable;

export type OpenArPositionFilters = {
  companyTag?: string | null;
  tenantTags?: string[] | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  scope?: import("./tenant-scope").TenantScope | null;
  salesman?: string | null;
  branch?: string | null;
  customer?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  age?: string | null;
  dueBucket?: string | null;
  terms?: string | null;
  overdueOnly?: boolean | string | null;
};

function money(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function twoDigitYear(y: number) {
  if (y >= 0 && y <= 79) return 2000 + y;
  if (y >= 80 && y <= 99) return 1900 + y;
  return y;
}

/** JS mirror of warehouseDateSql — tests prove YYYYMMDD / MM-DD-YYYY count. */
export function parseWarehouseDate(value: unknown): Date | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  const text = String(value).trim();
  if (!text) return null;

  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(text);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, m - 1, d));
  }

  const usLong = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (usLong) {
    const m = Number(usLong[1]);
    const d = Number(usLong[2]);
    const y = Number(usLong[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, m - 1, d));
  }

  const usShort = /^(\d{1,2})\/(\d{1,2})\/(\d{2})(?:\D|$)/.exec(text);
  if (usShort) {
    const m = Number(usShort[1]);
    const d = Number(usShort[2]);
    const y = twoDigitYear(Number(usShort[3]));
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, m - 1, d));
  }

  const usDash = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(text);
  if (usDash) {
    const m = Number(usDash[1]);
    const d = Number(usDash[2]);
    const y = Number(usDash[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, m - 1, d));
  }

  const yyyymmdd = /^(\d{8})$/.exec(text);
  if (yyyymmdd) {
    const raw = yyyymmdd[1];
    const y = Number(raw.slice(0, 4));
    const m = Number(raw.slice(4, 6));
    const d = Number(raw.slice(6, 8));
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(Date.UTC(y, m - 1, d));
  }

  return null;
}

/** Same rule as AR Open `is_overdue`: parsed due date strictly before NY today. */
export function isOpenArOverdue(due: unknown, asOf: Date = new Date()): boolean {
  const parsed = parseWarehouseDate(due);
  if (!parsed) return false;
  const days = daysPastDueOnNyCalendar(parsed.toISOString().slice(0, 10), asOf);
  return days != null && days > 0;
}

export function openArOverdueUnavailable(error?: string | null): OpenArOverdueUnavailable {
  return {
    ready: false,
    ar: null,
    arOverdue: null,
    arOverduePct: null,
    overduePctPoints: null,
    invoices: null,
    overdueInvoices: null,
    error: error ? String(error) : null,
  };
}

export function summarizeOpenArOverdue(invoices: OpenArInvoice[], asOf: Date = new Date()): OpenArOverdueSummary {
  const rows = Array.isArray(invoices) ? invoices : [];
  let ar = 0;
  let arOverdue = 0;
  let invoicesN = 0;
  let overdueInvoices = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    const balance = money(row.balance);
    invoicesN += 1;
    ar += balance;
    const overdue = row.overdue === true || row.overdue === 1 || row.overdue === "1" || isOpenArOverdue(row.dueDate, asOf);
    if (overdue) {
      arOverdue += balance;
      overdueInvoices += 1;
    }
  }
  const arOverduePct = ar > 0 ? arOverdue / ar : 0;
  return {
    ready: true,
    ar: ar,
    arOverdue: arOverdue,
    arOverduePct: arOverduePct,
    overduePctPoints: arOverduePct * 100,
    invoices: invoicesN,
    overdueInvoices: overdueInvoices,
    error: null,
  };
}

/** Brief (ratio) and AR Open (points) must report the same dollars / share. */
export function briefArMatchesOpenKpis(
  brief: { ar?: unknown; arOverdue?: unknown; arOverduePct?: unknown } | null,
  open: { balance?: unknown; overdueAmt?: unknown; overduePct?: unknown } | null
) {
  if (!brief || !open) return false;
  const briefAr = Number(brief.ar);
  const openAr = Number(open.balance);
  const briefOverdue = Number(brief.arOverdue);
  const openOverdue = Number(open.overdueAmt);
  if (!Number.isFinite(briefAr) || !Number.isFinite(openAr)) return false;
  if (!Number.isFinite(briefOverdue) || !Number.isFinite(openOverdue)) return false;
  if (Math.abs(briefAr - openAr) > 0.01) return false;
  if (Math.abs(briefOverdue - openOverdue) > 0.01) return false;
  const briefPctPoints = Number(brief.arOverduePct) > 1 ? Number(brief.arOverduePct) : Number(brief.arOverduePct) * 100;
  const openPct = Number(open.overduePct);
  if (!Number.isFinite(briefPctPoints) || !Number.isFinite(openPct)) return false;
  return Math.abs(briefPctPoints - openPct) < 0.05;
}

export function openArKpisFromPosition(position: OpenArPosition) {
  if (!position || !position.ready) {
    return {
      invoices: 0,
      balance: 0,
      overdueInvoices: 0,
      overdueAmt: 0,
      overduePct: 0,
      ready: false as const,
      error: position && position.error ? position.error : "unavailable",
    };
  }
  return {
    invoices: position.invoices,
    balance: position.ar,
    overdueInvoices: position.overdueInvoices,
    overdueAmt: position.arOverdue,
    overduePct: position.overduePctPoints,
    ready: true as const,
    error: null,
  };
}

export function briefArFromPosition(position: OpenArPosition) {
  if (!position || !position.ready) {
    return {
      ar: null as number | null,
      arOverdue: null as number | null,
      arOverduePct: null as number | null,
      arOverdueReady: false,
      arOverdueError: position && position.error ? position.error : "unavailable",
    };
  }
  return {
    ar: position.ar,
    arOverdue: position.arOverdue,
    arOverduePct: position.arOverduePct,
    arOverdueReady: true,
    arOverdueError: null as string | null,
  };
}

export function overduePctRatio(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

export function sidebarArFilters(input: {
  companyTag?: string | null;
  salesman?: string | null;
  branch?: string | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  tenantTags?: string[] | null;
  scope?: import("./tenant-scope").TenantScope | null;
}): Pick<OpenArPositionFilters, "companyTag" | "salesman" | "branch" | "tenantScope" | "tenantTags" | "scope"> {
  const salesman = input && input.salesman && String(input.salesman).trim() !== "all" ? String(input.salesman).trim() : null;
  const branch = input && input.branch && String(input.branch).trim() !== "all" ? String(input.branch).trim() : null;
  const companyTag = input && input.companyTag ? String(input.companyTag).trim() || null : null;
  const out: Pick<OpenArPositionFilters, "companyTag" | "salesman" | "branch" | "tenantScope" | "tenantTags" | "scope"> = {
    companyTag: companyTag,
    salesman: salesman,
    branch: branch,
  };
  if (input && input.tenantScope) out.tenantScope = input.tenantScope;
  if (input && input.tenantTags) out.tenantTags = input.tenantTags;
  if (input && input.scope) out.scope = input.scope;
  return out;
}

/**
 * Demo Mode overlays names only. Dollars stay real — same overdue on live and Demo.
 * forceDemo sessions are unrestricted (full book), same as Master.
 */
export function demoDoesNotChangeOverdue(live: OpenArOverdueSummary, demo: OpenArOverdueSummary) {
  return briefArMatchesOpenKpis(
    { ar: live.ar, arOverdue: live.arOverdue, arOverduePct: live.arOverduePct },
    { balance: demo.ar, overdueAmt: demo.arOverdue, overduePct: demo.overduePctPoints }
  );
}

export async function loadOpenArPosition(filters: OpenArPositionFilters = {}): Promise<OpenArPosition> {
  const { resolveNteTags } = await import("./tenantScopeQuery");
  const { salesmanByTenantUnnest } = await import("./tenant-scope");
  const tenantTags = resolveNteTags({
    companyTag: filters.companyTag,
    tenantTags: filters.tenantTags || undefined,
    tenantScope: filters.tenantScope || undefined,
    scope: filters.scope || undefined,
  });
  const sm = filters.scope
    ? salesmanByTenantUnnest(filters.scope)
    : {
        tags: tenantTags,
        restricted: tenantTags.map(function () {
          return false;
        }),
        codesCsv: tenantTags.map(function () {
          return "";
        }),
        needed: false,
      };
  const companyTag = filters.companyTag || tenantTags[0] || null;
  const salesman = filters.salesman && String(filters.salesman).trim() !== "all" ? filters.salesman : null;
  const branch = filters.branch && String(filters.branch).trim() !== "all" ? filters.branch : null;
  const customer = filters.customer || null;
  const startDate = filters.startDate || null;
  const endDate = filters.endDate || null;
  const ageFilter = filters.age || null;
  const dueFilter = filters.dueBucket || null;
  const termsFilter = filters.terms || null;
  const overdueOnly =
    filters.overdueOnly === true || String(filters.overdueOnly || "").trim() === "1" ? "1" : null;
  const joinHeader = shouldJoinInvoiceHForAr(salesman) || sm.needed;
  const { getSql } = await import("./db");
  const sql = getSql();

  try {
    const rows = await sql`
      WITH parsed AS (
        SELECT
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ar.balance), ',', ''), ' ', ''), '')::numeric, 0) as balance,
          COALESCE(NULLIF(TRIM(ar.terms), ''), 'Unknown') as terms,
          CASE
            WHEN NULLIF(TRIM(ar.invoice_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.invoice_date)::timestamp::date
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.invoice_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.invoice_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as inv_date,
          CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL
            WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(ar.due_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as due_date
        FROM public.nte_accounting_open_ar ar
        LEFT JOIN public.nte_invoice_h h ON (${joinHeader}::boolean)
          AND h.invoice_num = NULLIF(TRIM(ar.invoice_num), '')
          AND TRIM(h.tenant_id::text) = TRIM(ar.tenant_id::text)
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        WHERE 1=1
          AND TRIM(ar.tenant_id::text) = ANY(${tenantTags}::text[])
          AND (
            ${sm.needed}::boolean IS NOT TRUE
            OR EXISTS (
              SELECT 1 FROM unnest(${sm.tags}::text[], ${sm.restricted}::bool[], ${sm.codesCsv}::text[]) AS s(tag, r, c)
              WHERE TRIM(ar.tenant_id::text) = s.tag
                AND (NOT s.r OR LOWER(TRIM(COALESCE(NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), ''))) = ANY(string_to_array(LOWER(s.c), ',')))
            )
          )
          AND (${salesman}::text IS NULL OR (LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x) OR LOWER(NULLIF(TRIM(ar.slsmn), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x)))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(ar.cust_num), ''), NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(ar.shipto), ''), NULLIF(TRIM(ar.cust_num), ''), 'Unknown')) = LOWER(${customer})
          )
      ),
      computed AS (
        SELECT
          *,
          CASE
            WHEN inv_date IS NULL THEN 'Unknown'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 30 THEN '0-30'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 60 THEN '31-60'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 90 THEN '61-90'
            WHEN GREATEST(0, (now() AT TIME ZONE 'America/New_York')::date - inv_date) <= 150 THEN '91-150'
            ELSE '150+'
          END as age_bucket,
          CASE
            WHEN due_date IS NULL THEN 'Unknown'
            WHEN due_date >= (now() AT TIME ZONE 'America/New_York')::date THEN 'Current'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 30 THEN '1-30'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 60 THEN '31-60'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 90 THEN '61-90'
            WHEN ((now() AT TIME ZONE 'America/New_York')::date - due_date) <= 150 THEN '91-150'
            ELSE '150+'
          END as due_bucket,
          CASE WHEN due_date IS NOT NULL AND due_date < (now() AT TIME ZONE 'America/New_York')::date THEN 1 ELSE 0 END as is_overdue
        FROM parsed
        WHERE (${startDate}::date IS NULL OR inv_date BETWEEN ${startDate}::date AND ${endDate}::date)
      )
      SELECT
        COALESCE(SUM(balance), 0) as ar,
        COALESCE(SUM(CASE WHEN is_overdue = 1 THEN balance ELSE 0 END), 0) as ar_overdue,
        COALESCE(SUM(is_overdue), 0) as overdue_invoices,
        COUNT(*)::numeric as invoices
      FROM computed
      WHERE (${ageFilter}::text IS NULL OR age_bucket = ${ageFilter})
        AND (${dueFilter}::text IS NULL OR due_bucket = ${dueFilter})
        AND (${termsFilter}::text IS NULL OR terms = ${termsFilter})
        AND (${overdueOnly}::text IS NULL OR is_overdue = 1)
    `;
    const row = (Array.isArray(rows) && rows[0]) || {};
    const ar = money(row.ar);
    const arOverdue = money(row.ar_overdue);
    const arOverduePct = ar > 0 ? arOverdue / ar : 0;
    return {
      ready: true,
      ar: ar,
      arOverdue: arOverdue,
      arOverduePct: arOverduePct,
      overduePctPoints: arOverduePct * 100,
      invoices: money(row.invoices),
      overdueInvoices: money(row.overdue_invoices),
      error: null,
    };
  } catch (e: any) {
    logMaskedSetupError("open-ar", e);
    const msg = e && e.message ? String(e.message) : "";
    const copy = isTodoOrPermissionSetup(e, msg) ? PUBLIC_SETUP_MESSAGE : OPEN_AR_UNAVAILABLE;
    return openArOverdueUnavailable(copy);
  }
}
