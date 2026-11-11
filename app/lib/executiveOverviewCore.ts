// @ts-nocheck
import { getSql } from "./db";
import { querySalesmanScope, type TenantScope } from "./tenant-scope";
import { nteScopeFrag, nteTenantFrag, requireTenantScope, scopedSql } from "./scope-sql";
import { parseYearMonthForApi } from "./demo/resolveIdentityFilter";
import { dashHref } from "./dashHref";
import { buildExecutiveExceptions, isSyncGapZero } from "./executiveExceptions";
import { markPartialBriefSections } from "./briefReadiness";
import { applyCombinedUnconverted, combinedArUnavailable, ledgerAmount, ledgerWorkingCapital } from "./executiveOverviewMode";
import { briefArFromPosition, loadOpenArPosition, sidebarArFilters } from "./openArOverdue";
import { briefPctChange, briefSalesScanStart, executiveWindows } from "./years";

/** Cheap parse for money text columns. Nested REPLACE is far cheaper than a regex on every row. */
export const BRIEF_CORE_MONEY_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export const BRIEF_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesCountDistinct: false,
  usesCreateIndex: false,
  /** Same predicate as #156 — inv_date is text; do not compare the bare column to ::date. */
  invDatePredicate: "h.inv_date::date",
  money: BRIEF_CORE_MONEY_SQL,
  /** First paint scans this year only; LMTD/LYTD fill from slices. */
  scanCurrentYearOnly: true,
  /** Last week may start in late December; scan uses min(ytdStart, lastWeekStart), never a full prior year. */
  weekScanMayStraddleYear: true,
};

function num(value: unknown) {
  return Number(value) || 0;
}

export function briefDashHrefs(filters: {
  year: number | null;
  month: number | null;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  tenant?: string | null;
}) {
  return {
    salesScorecard: dashHref("/executive-scorecards/sales", filters),
    invoiceOverview: dashHref("/invoice-dash/overview", filters),
    arOpen: dashHref("/ar-ap-dash/open", filters),
    arOverdue: dashHref("/ar-ap-dash/open", filters, { overdue: "1" }),
    apOpen: dashHref("/ar-ap-dash/ap-open", filters),
    inventoryValue: dashHref("/inventory-dash/value", filters),
    inventoryShorts: dashHref("/inventory-dash/shorts", filters),
    opsOverview: dashHref("/operations-dash/overview", filters),
    opsBackorders: dashHref("/operations-dash/backorders", filters),
    quotesExpiring: dashHref("/open-order-dash/quotes", filters, { expireDays: "14" }),
    openOrders: dashHref("/open-order-dash/orders", filters),
    purchasingLate: dashHref("/purchasing-dash/late-inbound", filters),
    purchasingOverview: dashHref("/purchasing-dash/overview", filters),
  };
}

export type LoadExecutiveOverviewCoreOpts = {
  request: Request;
  companyTag: string | null;
  scope: TenantScope;
  salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
};

export type BriefSalesFilterOpts = {
  companyTag: string | null;
  scope: TenantScope;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  w: ReturnType<typeof executiveWindows>;
};

/**
 * LMTD + LYTD only. Runs on the slices lambda so first paint does not seq-scan last year.
 * Date predicate matches #156 (`h.inv_date::date`); Coder 4 owns that hotfix on loadCoreLedger.
 */
export async function loadBriefPriorSalesWindows(opts: BriefSalesFilterOpts) {
  const sql = scopedSql(getSql() as any);
  const companyTag = opts.companyTag;
  const tenantScope = requireTenantScope(opts.scope);
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const w = opts.w;
  const priorScanEnd = w.lmtdEnd > w.lytdEnd ? w.lmtdEnd : w.lytdEnd;
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lmtdStart}::date AND h.inv_date::date < (${w.lmtdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as lmtd,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as lytd,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as lytd_gp
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND ${nteScopeFrag("h", tenantScope)}
      AND h.inv_date IS NOT NULL
      AND h.inv_date::date >= ${w.lytdStart}::date
      AND h.inv_date::date < (${priorScanEnd}::date + INTERVAL '1 day')
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
        SELECT 1 FROM public.nte_invoice_d ddim
        WHERE ddim."INVOICE#" = h.invoice_num
        AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
          AND ${nteTenantFrag("ddim", tenantScope)}
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
      ))
  `;
  return {
    lmtd: num(rows[0] && rows[0].lmtd),
    lytd: num(rows[0] && rows[0].lytd),
    lytdGp: num(rows[0] && rows[0].lytd_gp),
  };
}

/**
 * Same five YTD/LYTD inputs the Sales Scorecard grades: header sales, GP,
 * invoice count, and distinct customers. Morning Brief must not drop the
 * last two and rescale the other weights.
 */
export async function loadBriefSalesScoreTotals(opts: BriefSalesFilterOpts) {
  const sql = scopedSql(getSql() as any);
  const tenantScope = requireTenantScope(opts.scope);
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const w = opts.w;
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_ly,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp_ly,
      COUNT(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN 1 END)::numeric as invoices,
      COUNT(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN 1 END)::numeric as invoices_ly,
      COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers,
      COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as customers_ly
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND ${nteScopeFrag("h", tenantScope)}
      AND h.inv_date IS NOT NULL
      AND h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.ytdEnd}::date
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
        SELECT 1 FROM public.nte_invoice_d ddim
        WHERE ddim."INVOICE#" = h.invoice_num
        AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
        AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
          AND ${nteTenantFrag("ddim", tenantScope)}
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
      ))
  `;
  const row = rows[0] || {};
  return {
    sales: num(row.sales),
    salesLy: num(row.sales_ly),
    gp: num(row.gp),
    gpLy: num(row.gp_ly),
    invoices: num(row.invoices),
    invoicesLy: num(row.invoices_ly),
    customers: num(row.customers),
    customersLy: num(row.customers_ly),
  };
}

/**
 * First-paint Morning Brief payload: this-year sales windows + AR/AP/inventory totals.
 * Open AR overdue uses loadOpenArPosition (same due-date rule as AR Open).
 * No COUNT DISTINCT, no invoice_h⋈AR unless salesman is set,
 * no inventory bundle / purchasing / predictions / LLM.
 */
export async function loadExecutiveOverviewCore(opts: LoadExecutiveOverviewCoreOpts) {
  const request = opts.request;
  const companyTag = opts.companyTag;
  const tenantScope = requireTenantScope(opts.scope);
  const salesmanScope = querySalesmanScope(tenantScope);
  const { salesman, branch, year, month, productLine, priceGroup } = await parseYearMonthForApi(
    request,
    undefined,
    salesmanScope,
    companyTag,
    tenantScope
  );
  const w = executiveWindows(year, month);
  const filters = {
    year: year,
    month: month,
    salesman: salesman,
    branch: branch,
    productLine: productLine,
    priceGroup: priceGroup,
    tenant: tenantScope.mode === "single" ? companyTag : null,
  };
  const hrefs = briefDashHrefs(filters);
  const sql = scopedSql(getSql() as any);
  const salesScanStart = briefSalesScanStart(w);

  const [salesRows, arPosition, apRows, invRows] = await Promise.all([
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.yesterday}::date AND h.inv_date::date < (${w.yesterday}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as yesterday,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.thisWeekStart}::date AND h.inv_date::date < (${w.thisWeekEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as this_week,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lastWeekToDateStart}::date AND h.inv_date::date < (${w.lastWeekToDateEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as last_week_to_date,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lastWeekStart}::date AND h.inv_date::date < (${w.lastWeekEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as last_week,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.mtdStart}::date AND h.inv_date::date < (${w.mtdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as mtd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as ytd_gp
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", tenantScope)}
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${salesScanStart}::date
        AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day')
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", tenantScope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    `,
    tenantScope.mode === "combined"
      ? Promise.resolve(null)
      : loadOpenArPosition(sidebarArFilters({ companyTag: companyTag, salesman: salesman, branch: branch })),
    sql`
      SELECT
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ap.balance), ',', ''), ' ', ''), '')::numeric, 0)), 0) as ap
      FROM public.nte_accounting_open_ap ap
      WHERE 1=1
        AND ${nteTenantFrag("ap", tenantScope)}
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') = ${branch})
    `.catch(function () {
      return null;
    }),
    sql`
      SELECT COALESCE(SUM(
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."01_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."02_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."03_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."04_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."05_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."06_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."07_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."08_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)
      ), 0) as inv_value
      FROM (
        SELECT DISTINCT ON (TRIM(v.tenant_id::text), TRIM(v.prod_num))
          v.*
        FROM public.nte_inventory_value v
        WHERE 1=1
          AND ${nteTenantFrag("v", tenantScope)}
        ORDER BY TRIM(v.tenant_id::text), TRIM(v.prod_num), v.loaded_at DESC NULLS LAST
      ) v
    `.catch(function () {
      return null;
    }),
  ]);

  const sales = salesRows[0] || {};
  const yesterday = num(sales.yesterday);
  const thisWeek = num(sales.this_week);
  const lastWeekToDate = num(sales.last_week_to_date);
  const lastWeek = num(sales.last_week);
  const mtd = num(sales.mtd);
  const ytd = num(sales.ytd);
  const ytdGp = num(sales.ytd_gp);
  const thisWeekVsLastWeekPct = briefPctChange(thisWeek, lastWeekToDate);
  const arFields = tenantScope.mode === "combined" ? combinedArUnavailable() : briefArFromPosition(arPosition);
  const ar = arFields.ar;
  const ap = apRows && apRows[0] ? ledgerAmount(apRows[0].ap) : null;
  const inventoryValue = invRows && invRows[0] ? ledgerAmount(invRows[0].inv_value) : null;
  const syncGapYesterday = isSyncGapZero(yesterday, ytd);
  const syncGapMonth = isSyncGapZero(mtd, ytd);
  const workingCapital = ledgerWorkingCapital(ar, inventoryValue, ap);
  const financialsIncomplete = ar == null || ap == null || inventoryValue == null;

  const snap = {
    asOf: w.asOf,
    gradeLetter: "—",
    gradeScore: null,
    gradeLabel: "",
    momDelta: null,
    ytd: ytd,
    lytd: null,
    ytdVsLytdPct: null,
    ar: ar,
    arOverdue: arFields.arOverdue,
    arOverduePct: arFields.arOverduePct,
    arOverdueReady: arFields.arOverdueReady,
    exceptionsReady: false,
    ap: ap,
    inventoryValue: inventoryValue,
    workingCapital: workingCapital,
    financialsIncomplete: financialsIncomplete,
    fillRate: null,
    backorderRate: null,
    shortValue: null,
    atRiskSkus: null,
    openOrders: null,
    openOrderSales: null,
    agedOpenOrders: null,
    agedOpenSales: null,
    expiringQuotes: null,
    expiringQuoteDollars: null,
    overdueOpenPos: null,
    openPoCount: null,
    openPoValue: null,
    syncGapYesterday: syncGapYesterday,
    syncGapMonth: syncGapMonth,
    hrefs: hrefs,
  };
  const exceptions = arFields.arOverdueReady
    ? buildExecutiveExceptions(snap).filter(function (row) {
        return row.id === "ar-overdue";
      })
    : [];

  const payload = {
    windows: w,
    ar: ar,
    arOverdue: arFields.arOverdue,
    arOverduePct: arFields.arOverduePct,
    arOverdueReady: arFields.arOverdueReady,
    arOverdueError: arFields.arOverdueError,
    ap: ap,
    apOverdue: null,
    inventoryValue: inventoryValue,
    workingCapital: workingCapital,
    financialsIncomplete: financialsIncomplete,
    yesterday: yesterday,
    thisWeek: thisWeek,
    lastWeek: lastWeek,
    lastWeekToDate: lastWeekToDate,
    thisWeekVsLastWeekPct: thisWeekVsLastWeekPct,
    mtd: mtd,
    ytd: ytd,
    ytdGp: ytdGp,
    gradeLetter: "—",
    gradeScore: null,
    gradeLabel: "",
    momDelta: null,
    fillRate: null,
    backorderRate: null,
    shortValue: null,
    atRiskSkus: null,
    openOrders: null,
    openOrderSales: null,
    agedOpenOrders: null,
    agedOpenSales: null,
    expiringQuotes: null,
    expiringQuoteDollars: null,
    overdueOpenPos: null,
    openPoCount: null,
    openPoValue: null,
    syncGapYesterday: syncGapYesterday,
    syncGapMonth: syncGapMonth,
    hrefs: hrefs,
    exceptions: exceptions,
    exceptionsReady: false,
    predictions: [],
    predictionGroups: null,
    predictDisclaimer: "",
    question: "How healthy is my company?",
    health: "",
    mikeBrief: { health: "", headline: "", drivers: [], actions: [], text: "" },
    mikeSays: "",
    mikeSource: "skipped",
    partial: "core",
  };
  return applyCombinedUnconverted(markPartialBriefSections(payload, "core", arFields.arOverdueReady), tenantScope);
}

