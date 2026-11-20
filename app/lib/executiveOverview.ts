// @ts-nocheck
import { getSql } from "./db";
import { querySalesmanScope, type TenantScope } from "./tenant-scope";
import { nteScopeFrag, nteTenantFrag, requireTenantScope, scopedSql } from "./scope-sql";
import { parseYearMonthForApi } from "./demo/resolveIdentityFilter";
import {
  buildExecutiveExceptions,
  buildMorningBrief,
  formatMorningBriefText,
  isSyncGapZero,
  morningBriefPrompt,
  sanitizePolishedHeadline,
} from "./executiveExceptions";
import { buildLacking, loadInventoryBundle, type InventoryBundle } from "./inventoryLib";
import { polish360Headline } from "./mikes360/assemble";
import { clampRate, parseOpsQuery } from "./opsQuery";
import { applyPredictionsToBrief, briefPredictions } from "./predictive/brief";
import { publicPredictGroup, publicPrediction } from "./predictive/public";
import { runPredictions } from "./predictive/run";
import { loadPurchasingOverview } from "./purchasingLib";
import { parsePurchasingQuery } from "./purchasingQuery";
import {
  DEFAULT_SALES_SCORE_WEIGHTS,
  parseSalesScoreWeightsFromSearch,
  salesLetterGrade,
  salesScoreFromTotals,
} from "./salesScorecard";
import { briefPctChange, executiveWindows, trailingScoreWindows } from "./years";
import { markPartialBriefSections } from "./briefReadiness";
import { briefDashHrefs, loadBriefPriorSalesWindows, loadBriefSalesScoreTotals, loadExecutiveOverviewCore } from "./executiveOverviewCore";
import {
  applyCombinedUnconverted,
  combinedArUnavailable,
  ledgerAmount,
  ledgerWorkingCapital,
  pickBriefSlicePayload,
  slicesShouldLoadCore,
  type ExecutiveOverviewLoadMode,
} from "./executiveOverviewMode";
import { briefArFromPosition, loadOpenArPosition, sidebarArFilters } from "./openArOverdue";

export type { ExecutiveOverviewLoadMode } from "./executiveOverviewMode";
export {
  executiveOverviewLoadMode,
  pickBriefSlicePayload,
  shouldJoinInvoiceHForAr,
  slicesShouldLoadCore,
} from "./executiveOverviewMode";
export { briefDashHrefs, loadExecutiveOverviewCore } from "./executiveOverviewCore";

function num(value: unknown) {
  return Number(value) || 0;
}

function pctChange(curr: number, prev: number) {
  if (!prev) return curr ? 1 : 0;
  return (curr - prev) / Math.abs(prev);
}

const EMPTY_OPS = { fillRate: null as number | null, backorderRate: null as number | null };
const EMPTY_QUOTES = { count: 0, dollars: 0 };
const EMPTY_SHORTS = { shortValue: 0, atRiskSkus: 0 };
const EMPTY_ORDERS = { orders: 0, sales: 0, agedOrders: 0, agedSales: 0 };

function shortsFromBundle(bundle: InventoryBundle | null) {
  if (!bundle) return EMPTY_SHORTS;
  const built = buildLacking(bundle, {
    products: [],
    ranks: [],
    warehouses: [],
    lines: [],
    priceGroups: [],
    vendors: [],
    demand: null,
    valueAnalysis: null,
  });
  return {
    shortValue: num(built && built.kpis && built.kpis.shortValue),
    atRiskSkus: num(built && built.kpis && built.kpis.atRiskSkus),
  };
}

async function mikeSays(request: Request, snap: any, exceptions: any[], predictions: any[]) {
  const brief = applyPredictionsToBrief(buildMorningBrief(snap, exceptions), predictions);
  const polished = await polish360Headline(
    request,
    "You are Mike. Rewrite the supplied CEO headline only. Do not invent metrics.",
    morningBriefPrompt(snap, exceptions, brief, predictions)
  );
  if (!polished.text) return { brief: brief, text: brief.text, source: "rules" as const };
  const headline = sanitizePolishedHeadline(polished.text, brief.health, brief.headline);
  const next = {
    health: brief.health,
    headline: headline,
    drivers: brief.drivers,
    actions: brief.actions,
    text: formatMorningBriefText({
      health: brief.health,
      headline: headline,
      drivers: brief.drivers,
      actions: brief.actions,
    }),
  };
  return { brief: next, text: next.text, source: polished.source };
}

async function loadOpsSignals(
  request: Request,
  companyTag: string | null,
  salesmanScope: import("./auth/salesmanFilter").SalesmanScope | null | undefined,
  tenantScope: TenantScope
) {
  const sql = scopedSql(getSql() as any);
  const tenantScopeResolved = requireTenantScope(tenantScope);
  const q = Object.assign({}, parseOpsQuery(request, salesmanScope), { companyTag: companyTag });
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const kpiStart = q.kpiStart;
  const kpiEnd = q.kpiEnd;
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${kpiStart}::date AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day') THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as shp,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${kpiStart}::date AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day') THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as ord,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${kpiStart}::date AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day') THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as bo
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", tenantScopeResolved)}
    WHERE 1=1
    AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND ${nteTenantFrag("d", tenantScopeResolved)}
        AND h.inv_date IS NOT NULL
      AND h.inv_date::date >= ${kpiStart}::date
      AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day')
      AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
      AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
  `;
  const ord = num(rows[0] && rows[0].ord);
  return {
    fillRate: clampRate(num(rows[0] && rows[0].shp), ord),
    backorderRate: clampRate(num(rows[0] && rows[0].bo), ord),
  };
}

async function loadOpenOrderSignals(
  salesman: string | null,
  branch: string | null,
  companyTag: string | null,
  tenantScope: TenantScope
) {
  const sql = scopedSql(getSql() as any);
  const tenantScopeResolved = requireTenantScope(tenantScope);
  const rows = await sql`
    SELECT
      COUNT(*)::numeric as orders,
      COALESCE(SUM(order_amt), 0) as sales,
      COALESCE(SUM(CASE WHEN age_days >= 91 THEN 1 ELSE 0 END), 0) as aged_orders,
      COALESCE(SUM(CASE WHEN age_days >= 91 THEN order_amt ELSE 0 END), 0) as aged_sales
    FROM (
      SELECT
        COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(h.open_amt), '[,[:space:]]', '', 'g'), '')::numeric,
          NULLIF(REGEXP_REPLACE(TRIM(h.ord_val), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        ) as order_amt,
        GREATEST(
          0,
          (now() AT TIME ZONE 'America/New_York')::date - (
            CASE
              WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
              WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END
          )
        ) as age_days
      FROM public.nte_so_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", tenantScopeResolved)}
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    ) x
  `;
  return {
    orders: num(rows[0] && rows[0].orders),
    sales: num(rows[0] && rows[0].sales),
    agedOrders: num(rows[0] && rows[0].aged_orders),
    agedSales: num(rows[0] && rows[0].aged_sales),
  };
}

async function loadPurchasingSignals(request: Request, companyTag: string | null) {
  const q = Object.assign({}, parsePurchasingQuery(request), { companyTag: companyTag });
  const data = await loadPurchasingOverview(q);
  const kpis = (data && data.kpis) || {};
  const overdue = kpis.overdueOpenPos;
  const openCount = kpis.openPoCount;
  if (overdue == null && openCount == null) return null;
  const past = kpis.pastPromisePos;
  const aged = kpis.agedNoDuePos;
  return {
    overdueOpenPos: overdue == null || !Number.isFinite(Number(overdue)) ? null : num(overdue),
    pastPromisePos: past == null || !Number.isFinite(Number(past)) ? null : num(past),
    agedNoDuePos: aged == null || !Number.isFinite(Number(aged)) ? null : num(aged),
    openPoCount: openCount == null || !Number.isFinite(Number(openCount)) ? null : num(openCount),
    openPoValue: kpis.openPoValue == null || !Number.isFinite(Number(kpis.openPoValue)) ? null : num(kpis.openPoValue),
  };
}

async function loadExpiringQuotes(
  salesman: string | null,
  branch: string | null,
  companyTag: string | null,
  tenantScope: TenantScope
) {
  const sql = scopedSql(getSql() as any);
  const tenantScopeResolved = requireTenantScope(tenantScope);
  const rows = await sql`
    SELECT
      COUNT(*)::numeric as quotes,
      COALESCE(SUM(mdse), 0) as dollars
    FROM (
      SELECT
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_tot), '[,[:space:]]', '', 'g'), '')::numeric, 0) as mdse,
        CASE
          WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
          WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
          WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
          WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
          WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
          ELSE NULL
        END as exp_date,
        (c.quote_num IS NOT NULL) as converted
      FROM public.nte_quotes_h h
      LEFT JOIN (
        SELECT DISTINCT TRIM(tenant_id::text) as tenant_tag, NULLIF(TRIM(quote_num), '') as quote_num
            FROM public.nte_quotes_converted
            WHERE TRIM(tenant_id::text) = ANY(${tenantScopeResolved.tenantTags}::text[])
      ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '') AND c.tenant_tag = TRIM(h.tenant_id::text)
      WHERE 1=1
        AND ${nteScopeFrag("h", tenantScopeResolved)}
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    ) x
    WHERE converted = false
      AND exp_date IS NOT NULL
      AND exp_date >= (now() AT TIME ZONE 'America/New_York')::date
      AND exp_date <= ((now() AT TIME ZONE 'America/New_York')::date + 14)
  `;
  return {
    count: num(rows[0] && rows[0].quotes),
    dollars: num(rows[0] && rows[0].dollars),
  };
}

async function loadCoreLedger(opts: {
  companyTag: string | null;
  scope: TenantScope;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  w: ReturnType<typeof executiveWindows>;
  thisStart: string;
  thisEnd: string;
  thisLyStart: string;
  thisLyEnd: string;
  priorStart: string;
  priorEnd: string;
  priorLyStart: string;
  priorLyEnd: string;
  scanStart: string;
  scanEnd: string;
}) {
  const sql = scopedSql(getSql() as any);
  const companyTag = opts.companyTag;
  const tenantScope = requireTenantScope(opts.scope);
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const w = opts.w;
  const [salesRows, arPosition, apRows, invRows] = await Promise.all([
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.yesterday}::date AND h.inv_date::date < (${w.yesterday}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as yesterday,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.thisWeekStart}::date AND h.inv_date::date < (${w.thisWeekEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as this_week,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lastWeekToDateStart}::date AND h.inv_date::date < (${w.lastWeekToDateEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as last_week_to_date,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lastWeekStart}::date AND h.inv_date::date < (${w.lastWeekEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as last_week,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.mtdStart}::date AND h.inv_date::date < (${w.mtdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as mtd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lmtdStart}::date AND h.inv_date::date < (${w.lmtdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lmtd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lytd,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd_gp,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lytd_gp,
        COUNT(CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as ytd_invoices,
        COUNT(CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as lytd_invoices,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${w.ytdStart}::date AND h.inv_date::date < (${w.ytdEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as ytd_customers,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${w.lytdStart}::date AND h.inv_date::date < (${w.lytdEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as lytd_customers,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.thisStart}::date AND h.inv_date::date < (${opts.thisEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.thisLyStart}::date AND h.inv_date::date < (${opts.thisLyEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_sales_ly,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.thisStart}::date AND h.inv_date::date < (${opts.thisEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_gp,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.thisLyStart}::date AND h.inv_date::date < (${opts.thisLyEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_gp_ly,
        COUNT(CASE WHEN h.inv_date::date >= ${opts.thisStart}::date AND h.inv_date::date < (${opts.thisEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m0_invoices,
        COUNT(CASE WHEN h.inv_date::date >= ${opts.thisLyStart}::date AND h.inv_date::date < (${opts.thisLyEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m0_invoices_ly,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${opts.thisStart}::date AND h.inv_date::date < (${opts.thisEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${opts.thisLyStart}::date AND h.inv_date::date < (${opts.thisLyEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers_ly,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.priorStart}::date AND h.inv_date::date < (${opts.priorEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_sales,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.priorLyStart}::date AND h.inv_date::date < (${opts.priorLyEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_sales_ly,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.priorStart}::date AND h.inv_date::date < (${opts.priorEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_gp,
        COALESCE(SUM(CASE WHEN h.inv_date::date >= ${opts.priorLyStart}::date AND h.inv_date::date < (${opts.priorLyEnd}::date + INTERVAL '1 day') THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_gp_ly,
        COUNT(CASE WHEN h.inv_date::date >= ${opts.priorStart}::date AND h.inv_date::date < (${opts.priorEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m1_invoices,
        COUNT(CASE WHEN h.inv_date::date >= ${opts.priorLyStart}::date AND h.inv_date::date < (${opts.priorLyEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m1_invoices_ly,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${opts.priorStart}::date AND h.inv_date::date < (${opts.priorEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers,
        COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${opts.priorLyStart}::date AND h.inv_date::date < (${opts.priorLyEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers_ly
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", tenantScope)}
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${opts.scanStart}::date
        AND h.inv_date::date < (${opts.scanEnd}::date + INTERVAL '1 day')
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
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(ap.balance), ',', ''), ' ', ''), '')::numeric, 0)), 0) as ap,
        COALESCE(SUM(CASE
          WHEN NULLIF(TRIM(ap.due_date), '') IS NOT NULL
            AND (
              CASE
                WHEN TRIM(ap.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ap.due_date)::timestamp::date
                WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                ELSE NULL
              END
            ) < (now() AT TIME ZONE 'America/New_York')::date
          THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          ELSE 0
        END), 0) as ap_overdue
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
  const arFields = tenantScope.mode === "combined" ? combinedArUnavailable() : briefArFromPosition(arPosition);
  return {
    sales: salesRows[0] || {},
    ar: {
      ar: arFields.ar,
      ar_overdue: arFields.arOverdue,
    },
    arPosition: arPosition,
    ap: apRows && apRows[0] ? apRows[0] : null,
    inv: invRows && invRows[0] ? invRows[0] : null,
  };
}

const EMPTY_MONTH_SCORE_TOTALS = {
  sales: 0,
  salesLy: 0,
  gp: 0,
  gpLy: 0,
  invoices: 0,
  invoicesLy: 0,
  customers: 0,
  customersLy: 0,
};

/**
 * This-month vs prior-month score windows for Brief MoM pts.
 * Slices-only: first paint must not seq-scan these windows on core.
 */
export async function loadBriefMonthScoreWindows(opts: {
  companyTag: string | null;
  scope: TenantScope;
  salesman: string | null;
  branch: string | null;
  productLine: string | null;
  priceGroup: string | null;
  year: number | null;
  month: number | null;
  now?: Date;
}) {
  const monthWindows = trailingScoreWindows(opts.year, opts.month, opts.now || new Date(), false);
  const thisW = monthWindows[monthWindows.length - 1];
  const priorW = monthWindows[monthWindows.length - 2];
  if (!thisW || !priorW) {
    return { thisTotals: EMPTY_MONTH_SCORE_TOTALS, priorTotals: EMPTY_MONTH_SCORE_TOTALS };
  }
  const sql = scopedSql(getSql() as any);
  const companyTag = opts.companyTag;
  const tenantScope = requireTenantScope(opts.scope);
  const salesman = opts.salesman;
  const branch = opts.branch;
  const productLine = opts.productLine;
  const priceGroup = opts.priceGroup;
  const scanDates = [thisW.start, thisW.lyStart, priorW.start, priorW.lyStart].sort();
  const scanStart = scanDates[0];
  const scanEnd = thisW.end > thisW.lyEnd ? thisW.end : thisW.lyEnd;
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${thisW.start}::date AND h.inv_date::date < (${thisW.end}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m0_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${thisW.lyStart}::date AND h.inv_date::date < (${thisW.lyEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m0_sales_ly,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${thisW.start}::date AND h.inv_date::date < (${thisW.end}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m0_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${thisW.lyStart}::date AND h.inv_date::date < (${thisW.lyEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m0_gp_ly,
      COUNT(CASE WHEN h.inv_date::date >= ${thisW.start}::date AND h.inv_date::date < (${thisW.end}::date + INTERVAL '1 day') THEN 1 END)::numeric as m0_invoices,
      COUNT(CASE WHEN h.inv_date::date >= ${thisW.lyStart}::date AND h.inv_date::date < (${thisW.lyEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m0_invoices_ly,
      COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${thisW.start}::date AND h.inv_date::date < (${thisW.end}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers,
      COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${thisW.lyStart}::date AND h.inv_date::date < (${thisW.lyEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers_ly,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${priorW.start}::date AND h.inv_date::date < (${priorW.end}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m1_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${priorW.lyStart}::date AND h.inv_date::date < (${priorW.lyEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m1_sales_ly,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${priorW.start}::date AND h.inv_date::date < (${priorW.end}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m1_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date >= ${priorW.lyStart}::date AND h.inv_date::date < (${priorW.lyEnd}::date + INTERVAL '1 day') THEN NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric ELSE 0 END), 0) as m1_gp_ly,
      COUNT(CASE WHEN h.inv_date::date >= ${priorW.start}::date AND h.inv_date::date < (${priorW.end}::date + INTERVAL '1 day') THEN 1 END)::numeric as m1_invoices,
      COUNT(CASE WHEN h.inv_date::date >= ${priorW.lyStart}::date AND h.inv_date::date < (${priorW.lyEnd}::date + INTERVAL '1 day') THEN 1 END)::numeric as m1_invoices_ly,
      COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${priorW.start}::date AND h.inv_date::date < (${priorW.end}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers,
      COUNT(DISTINCT CASE WHEN h.inv_date::date >= ${priorW.lyStart}::date AND h.inv_date::date < (${priorW.lyEnd}::date + INTERVAL '1 day') THEN TRIM(h.tenant_id::text) || '|' || NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers_ly
    FROM public.nte_invoice_h h
    WHERE 1=1
      AND ${nteScopeFrag("h", tenantScope)}
      AND h.inv_date IS NOT NULL
      AND h.inv_date::date >= ${scanStart}::date
      AND h.inv_date::date < (${scanEnd}::date + INTERVAL '1 day')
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
  const row = (Array.isArray(rows) && rows[0]) || {};
  return {
    thisTotals: {
      sales: num(row.m0_sales),
      salesLy: num(row.m0_sales_ly),
      gp: num(row.m0_gp),
      gpLy: num(row.m0_gp_ly),
      invoices: num(row.m0_invoices),
      invoicesLy: num(row.m0_invoices_ly),
      customers: num(row.m0_customers),
      customersLy: num(row.m0_customers_ly),
    },
    priorTotals: {
      sales: num(row.m1_sales),
      salesLy: num(row.m1_sales_ly),
      gp: num(row.m1_gp),
      gpLy: num(row.m1_gp_ly),
      invoices: num(row.m1_invoices),
      invoicesLy: num(row.m1_invoices_ly),
      customers: num(row.m1_customers),
      customersLy: num(row.m1_customers_ly),
    },
  };
}

export type LoadExecutiveOverviewOpts = {
  request: Request;
  companyTag: string | null;
  scope: TenantScope;
  allowedTabs: string[] | null;
  isMaster: boolean;
  mode?: ExecutiveOverviewLoadMode;
  skipNarrative?: boolean;
  salesmanScope?: import("./auth/salesmanFilter").SalesmanScope | null;
};

export async function loadExecutiveOverview(opts: LoadExecutiveOverviewOpts) {
  const request = opts.request;
  const companyTag = opts.companyTag;
  const tenantScope = requireTenantScope(opts.scope);
  const mode: ExecutiveOverviewLoadMode = opts.mode === "core" || opts.mode === "slices" ? opts.mode : "full";
  const skipNarrative = !!opts.skipNarrative;
  const salesmanScope = querySalesmanScope(tenantScope);
  const { salesman, branch, year, month, productLine, priceGroup } = await parseYearMonthForApi(
    request,
    undefined,
    salesmanScope,
    companyTag,
    tenantScope
  );
  const w = executiveWindows(year, month);
  const monthWindows = trailingScoreWindows(year, month, new Date(), false);
  const thisW = monthWindows[monthWindows.length - 1];
  const priorW = monthWindows[monthWindows.length - 2];
  const thisStart = thisW.start;
  const thisEnd = thisW.end;
  const thisLyStart = thisW.lyStart;
  const thisLyEnd = thisW.lyEnd;
  const priorStart = priorW.start;
  const priorEnd = priorW.end;
  const priorLyStart = priorW.lyStart;
  const priorLyEnd = priorW.lyEnd;
  const scanDates = [w.yesterday, w.lmtdStart, w.lytdStart, thisLyStart, priorStart, priorLyStart].sort();
  const scanStart = scanDates[0];
  const scanEnd = w.ytdEnd;
  const filters = {
    year: year,
    month: month,
    salesman: salesman,
    branch: branch,
    productLine: productLine,
    priceGroup: priceGroup,
    tenant: tenantScope.mode === "single" ? companyTag : null,
  };
  if (mode === "core") {
    return loadExecutiveOverviewCore({
      request: request,
      companyTag: companyTag,
      scope: tenantScope,
      salesmanScope: salesmanScope,
    });
  }

  const hrefs = briefDashHrefs(filters);
  const weights = parseSalesScoreWeightsFromSearch(new URL(request.url).searchParams);
  const needCore = slicesShouldLoadCore(mode);
  const needSlices = mode !== "core";
  const needPredict = mode !== "core" && (mode === "slices" || !skipNarrative);
  const needLlm = mode === "full" && !skipNarrative;

  const skipForeignSlices = tenantScope.mode === "combined";
  const bundleP =
    !skipForeignSlices && (needSlices || needPredict)
      ? loadInventoryBundle(companyTag).catch(function () {
          return null;
        })
      : Promise.resolve(null);

  const coreP = needCore
    ? loadCoreLedger({
        companyTag: companyTag,
        scope: tenantScope,
        salesman: salesman,
        branch: branch,
        productLine: productLine,
        priceGroup: priceGroup,
        w: w,
        thisStart: thisStart,
        thisEnd: thisEnd,
        thisLyStart: thisLyStart,
        thisLyEnd: thisLyEnd,
        priorStart: priorStart,
        priorEnd: priorEnd,
        priorLyStart: priorLyStart,
        priorLyEnd: priorLyEnd,
        scanStart: scanStart,
        scanEnd: scanEnd,
      })
    : Promise.resolve(null);

  const opsP = needSlices
    ? loadOpsSignals(request, companyTag, salesmanScope, tenantScope).catch(function () {
        return EMPTY_OPS;
      })
    : Promise.resolve(EMPTY_OPS);
  const quotesP = needSlices
    ? loadExpiringQuotes(salesman, branch, companyTag, tenantScope).catch(function () {
        return EMPTY_QUOTES;
      })
    : Promise.resolve(EMPTY_QUOTES);
  const shortsP =
    skipForeignSlices
      ? Promise.resolve({ shortValue: null as number | null, atRiskSkus: null as number | null })
      : needSlices
        ? bundleP.then(shortsFromBundle).catch(function () {
            return EMPTY_SHORTS;
          })
        : Promise.resolve(EMPTY_SHORTS);
  const openOrdersP = needSlices
    ? loadOpenOrderSignals(salesman, branch, companyTag, tenantScope).catch(function () {
        return EMPTY_ORDERS;
      })
    : Promise.resolve(EMPTY_ORDERS);
  const purchasingP =
    skipForeignSlices
      ? Promise.resolve(null)
      : needSlices
        ? loadPurchasingSignals(request, companyTag).catch(function () {
            return null;
          })
        : Promise.resolve(null);
  const priorSalesP =
    mode === "slices"
      ? loadBriefPriorSalesWindows({
          companyTag: companyTag,
          scope: tenantScope,
          salesman: salesman,
          branch: branch,
          productLine: productLine,
          priceGroup: priceGroup,
          w: w,
        }).catch(function () {
          return { lmtd: null, lytd: null, lytdGp: null };
        })
      : Promise.resolve(null);
  const salesScoreTotalsP =
    mode === "slices"
      ? loadBriefSalesScoreTotals({
          companyTag: companyTag,
          scope: tenantScope,
          salesman: salesman,
          branch: branch,
          productLine: productLine,
          priceGroup: priceGroup,
          w: w,
        }).catch(function () {
          return null;
        })
      : Promise.resolve(null);
  const monthScoreP =
    mode === "slices"
      ? loadBriefMonthScoreWindows({
          companyTag: companyTag,
          scope: tenantScope,
          salesman: salesman,
          branch: branch,
          productLine: productLine,
          priceGroup: priceGroup,
          year: year,
          month: month,
        }).catch(function () {
          return { thisTotals: EMPTY_MONTH_SCORE_TOTALS, priorTotals: EMPTY_MONTH_SCORE_TOTALS };
        })
      : Promise.resolve(null);
  const predictP =
    skipForeignSlices
      ? Promise.resolve(null)
      : needPredict
        ? bundleP
            .then(function (bundle) {
              return runPredictions(
                {
                  request: request,
                  companyTag: companyTag,
                  year: year != null ? String(year) : "all",
                  month: month != null ? String(month) : "all",
                  salesman: salesman || "all",
                  branch: branch || "all",
                  productLine: productLine || "all",
                  priceGroup: priceGroup || "all",
                  allowedTabs: opts.allowedTabs,
                  isMaster: opts.isMaster,
                },
                { inventoryBundle: bundle }
              );
            })
            .catch(function () {
              return null;
            })
        : Promise.resolve(null);
  const arPositionP =
    skipForeignSlices
      ? Promise.resolve(null)
      : !needCore && needSlices
        ? loadOpenArPosition(sidebarArFilters({ companyTag: companyTag, salesman: salesman, branch: branch }))
        : Promise.resolve(null);

  const [core, ops, quotes, shorts, openOrders, purchasing, predictResult, priorSales, salesScoreTotals, monthScore, sliceArPosition] =
    await Promise.all([
    coreP,
    opsP,
    quotesP,
    shortsP,
    openOrdersP,
    purchasingP,
    predictP,
    priorSalesP,
    salesScoreTotalsP,
    monthScoreP,
    arPositionP,
  ]);

  const sales = (core && core.sales) || {};
  const yesterday = num(sales.yesterday);
  const thisWeek = num(sales.this_week);
  const lastWeekToDate = num(sales.last_week_to_date);
  const lastWeek = num(sales.last_week);
  const mtd = num(sales.mtd);
  const lmtd = priorSales ? priorSales.lmtd : sales.lmtd;
  const ytd = num(sales.ytd);
  const lytd = priorSales ? priorSales.lytd : sales.lytd;
  const ytdGp = num(sales.ytd_gp);
  const lytdGp = priorSales ? priorSales.lytdGp : sales.lytd_gp;
  const arPosition = (core && core.arPosition) || sliceArPosition;
  const arFields = skipForeignSlices ? combinedArUnavailable() : briefArFromPosition(arPosition);
  const ar = arFields.ar;
  const arOverdue = arFields.arOverdue;
  const arOverduePct = arFields.arOverduePct;
  const ap = core && core.ap ? ledgerAmount(core.ap.ap) : null;
  const apOverdue = core && core.ap && core.ap.ap_overdue != null ? ledgerAmount(core.ap.ap_overdue) : null;
  const inventoryValue = core && core.inv ? ledgerAmount(core.inv.inv_value) : null;
  const workingCapital = ledgerWorkingCapital(ar, inventoryValue, ap);
  const financialsIncomplete = ar == null || ap == null || inventoryValue == null;
  const thisWeekVsLastWeekPct = briefPctChange(thisWeek, lastWeekToDate);
  const mtdVsLmtdPct = lmtd == null ? null : pctChange(mtd, num(lmtd));
  const ytdVsLytdPct = lytd == null ? null : pctChange(ytd, num(lytd));
  const mix =
    weights.sales + weights.gp + weights.gpPct + weights.customers + weights.avgInvoice === 100
      ? weights
      : DEFAULT_SALES_SCORE_WEIGHTS;

  // Slices does not reload the current-year ledger. Scoring $0 YTD vs a real LYTD
  // produces a fake 0.0/F. Leave the grade unscored; the client merge fills it.
  const canScoreYtd = needCore;
  const ytdScored = canScoreYtd
    ? salesScoreFromTotals(
        {
          sales: ytd,
          salesLy: lytd,
          gp: ytdGp,
          gpLy: num(sales.lytd_gp),
          invoices: num(sales.ytd_invoices),
          invoicesLy: num(sales.lytd_invoices),
          customers: num(sales.ytd_customers),
          customersLy: num(sales.lytd_customers),
        },
        mix
      )
    : { score: null, usableWeight: 0 };
  const gradeScore = ytdScored.usableWeight > 0 ? ytdScored.score : null;
  const grade = salesLetterGrade(gradeScore);
  const thisMonthTotals = monthScore
    ? monthScore.thisTotals
    : {
        sales: num(sales.m0_sales),
        salesLy: num(sales.m0_sales_ly),
        gp: num(sales.m0_gp),
        gpLy: num(sales.m0_gp_ly),
        invoices: num(sales.m0_invoices),
        invoicesLy: num(sales.m0_invoices_ly),
        customers: num(sales.m0_customers),
        customersLy: num(sales.m0_customers_ly),
      };
  const priorMonthTotals = monthScore
    ? monthScore.priorTotals
    : {
        sales: num(sales.m1_sales),
        salesLy: num(sales.m1_sales_ly),
        gp: num(sales.m1_gp),
        gpLy: num(sales.m1_gp_ly),
        invoices: num(sales.m1_invoices),
        invoicesLy: num(sales.m1_invoices_ly),
        customers: num(sales.m1_customers),
        customersLy: num(sales.m1_customers_ly),
      };
  const thisScored = salesScoreFromTotals(thisMonthTotals, mix);
  const priorScored = salesScoreFromTotals(priorMonthTotals, mix);
  const syncGapYesterday = isSyncGapZero(yesterday, ytd);
  const syncGapMonth = isSyncGapZero(thisMonthTotals.sales, ytd);
  const monthScoreValue = thisScored.usableWeight > 0 ? thisScored.score : null;
  const priorMonthScoreValue = priorScored.usableWeight > 0 ? priorScored.score : null;
  const momDelta =
    !syncGapMonth && monthScoreValue != null && priorMonthScoreValue != null
      ? Math.round((monthScoreValue - priorMonthScoreValue) * 10) / 10
      : null;

  const fillRate = ops && ops.fillRate != null ? ops.fillRate : null;
  const backorderRate = ops && ops.backorderRate != null ? ops.backorderRate : null;
  const snap = {
    asOf: w.asOf,
    gradeLetter: grade.letter,
    gradeScore: gradeScore,
    gradeLabel: grade.label,
    momDelta: momDelta,
    monthScore: monthScoreValue,
    priorMonthScore: priorMonthScoreValue,
    ytd: ytd,
    lytd: lytd == null ? null : num(lytd),
    ytdVsLytdPct: ytdVsLytdPct == null ? null : Math.round(ytdVsLytdPct * 1000) / 1000,
    ar: ar,
    arOverdue: arOverdue,
    arOverduePct: arOverduePct,
    arOverdueReady: arFields.arOverdueReady,
    exceptionsReady: true,
    ap: ap,
    inventoryValue: inventoryValue,
    workingCapital: workingCapital,
    fillRate: fillRate,
    backorderRate: backorderRate,
    shortValue: shorts.shortValue,
    atRiskSkus: shorts.atRiskSkus,
    openOrders: openOrders.orders,
    openOrderSales: openOrders.sales,
    agedOpenOrders: openOrders.agedOrders,
    agedOpenSales: openOrders.agedSales,
    expiringQuotes: quotes.count,
    expiringQuoteDollars: quotes.dollars,
    overdueOpenPos: purchasing ? purchasing.overdueOpenPos : null,
    pastPromisePos: purchasing ? purchasing.pastPromisePos : null,
    agedNoDuePos: purchasing ? purchasing.agedNoDuePos : null,
    openPoCount: purchasing ? purchasing.openPoCount : null,
    openPoValue: purchasing ? purchasing.openPoValue : null,
    syncGapYesterday: syncGapYesterday,
    syncGapMonth: syncGapMonth,
    hrefs: hrefs,
  };
  const exceptions = buildExecutiveExceptions(snap);
  const forecasts = briefPredictions(predictResult, 8);
  const deterministic = applyPredictionsToBrief(buildMorningBrief(snap, exceptions), forecasts);
  const mike = needLlm
    ? await mikeSays(request, snap, exceptions, forecasts)
    : { text: deterministic.text, source: skipNarrative || mode === "core" ? "skipped" : "rules", brief: deterministic };

  const payload: Record<string, unknown> = {
    windows: w,
    ar: ar,
    arOverdue: arOverdue,
    arOverduePct: arOverduePct,
    arOverdueReady: arFields.arOverdueReady,
    arOverdueError: arFields.arOverdueError,
    ap: ap,
    apOverdue: apOverdue,
    inventoryValue: inventoryValue,
    workingCapital: workingCapital,
    financialsIncomplete: financialsIncomplete,
    yesterday: yesterday,
    thisWeek: thisWeek,
    lastWeek: lastWeek,
    lastWeekToDate: lastWeekToDate,
    thisWeekVsLastWeekPct: thisWeekVsLastWeekPct,
    mtd: mtd,
    lmtd: lmtd,
    ytd: ytd,
    lytd: lytd,
    ytdGp: ytdGp,
    lytdGp: lytdGp,
    mtdVsLmtdPct: mtdVsLmtdPct,
    ytdVsLytdPct: ytdVsLytdPct,
    gradeLetter: grade.letter,
    gradeScore: gradeScore,
    gradeLabel: grade.label,
    momDelta: momDelta,
    monthScore: monthScoreValue,
    priorMonthScore: priorMonthScoreValue,
    salesScoreTotals: salesScoreTotals,
    fillRate: fillRate,
    backorderRate: backorderRate,
    shortValue: shorts.shortValue,
    atRiskSkus: shorts.atRiskSkus,
    openOrders: openOrders.orders,
    openOrderSales: openOrders.sales,
    agedOpenOrders: openOrders.agedOrders,
    agedOpenSales: openOrders.agedSales,
    expiringQuotes: quotes.count,
    expiringQuoteDollars: quotes.dollars,
    overdueOpenPos: purchasing ? purchasing.overdueOpenPos : null,
    pastPromisePos: purchasing ? purchasing.pastPromisePos : null,
    agedNoDuePos: purchasing ? purchasing.agedNoDuePos : null,
    openPoCount: purchasing ? purchasing.openPoCount : null,
    openPoValue: purchasing ? purchasing.openPoValue : null,
    syncGapYesterday: syncGapYesterday,
    syncGapMonth: syncGapMonth,
    hrefs: hrefs,
    exceptions: exceptions,
    exceptionsReady: true,
    predictions: predictResult ? predictResult.predictions.map(publicPrediction) : [],
    predictionGroups: predictResult ? predictResult.groups.map(publicPredictGroup) : [],
    predictDisclaimer: predictResult ? predictResult.disclaimer : "",
    predictAsOf: predictResult ? predictResult.asOf : "",
    question: "How healthy is my company?",
    health: mike.brief ? mike.brief.health : deterministic.health,
    mikeBrief: mike.brief,
    mikeSays: mike.text,
    mikeSource: mike.source,
  };
  const marked = markPartialBriefSections(payload, mode === "slices" ? "slices" : "full", arFields.arOverdueReady);
  if (mode === "slices") return applyCombinedUnconverted(pickBriefSlicePayload(marked), tenantScope);
  return applyCombinedUnconverted(marked, tenantScope);
}
