import { getSql } from "../db";
import { sessionDemoEnabled } from "../demo/session";
import { parseInvoiceYearMonth } from "../invoiceSalesmanResolve";
import { nteScopeFrag, nteTenantFrag, scopedSql } from "../scope-sql";
import { querySalesmanScope, requireApiTenantScope } from "../tenant-scope";
import { executiveWindows, invoiceKpiCompare, ytdLytdWindow } from "../years";
import {
  identitySlice,
  isApWhatIfKind,
  isArWhatIfKind,
  isGlWhatIfKind,
  isInvWhatIfKind,
  isOpenOrderWhatIfKind,
  isOpsWhatIfKind,
  isPoWhatIfKind,
  isReturnsWhatIfKind,
  sliceFromBook,
  type WhatIfSlice,
} from "./apply";
import type { OpenOrderMix } from "./openOrder";
import { loadReturnsSqlMix, type ReturnsMix } from "./returns";
import { scenarioFromRequest, type WhatIfScenario } from "./scenario";

export type WhatIfScales = {
  scenario: WhatIfScenario;
  window: WhatIfSlice;
  ytd: WhatIfSlice;
  lytd: WhatIfSlice;
  mtd: WhatIfSlice;
  prior: WhatIfSlice;
  openOrder?: OpenOrderMix;
  returnsMix?: ReturnsMix;
};

function num(value: unknown) {
  return Number(value) || 0;
}

function earliest(dates: string[]) {
  const sorted = dates.filter(Boolean).sort();
  return sorted[0];
}

function latest(dates: string[]) {
  const sorted = dates.filter(Boolean).sort();
  return sorted[sorted.length - 1];
}

/**
 * One read of header merchandise $ and gross profit for the windows the invoice
 * dashboards already use. Breakdowns then share that what-if so they still add up.
 * Returns null when the request has no what-if, so live screens stay on actuals.
 */
export async function loadWhatIfScales(request: Request): Promise<WhatIfScales | null> {
  const scenario = scenarioFromRequest(request);
  if (!scenario) return null;
  if (
    isOpenOrderWhatIfKind(scenario.kind) ||
    isReturnsWhatIfKind(scenario.kind) ||
    isGlWhatIfKind(scenario.kind) ||
    isArWhatIfKind(scenario.kind) ||
    isApWhatIfKind(scenario.kind) ||
    isInvWhatIfKind(scenario.kind) ||
    isOpsWhatIfKind(scenario.kind) ||
    isPoWhatIfKind(scenario.kind)
  ) {
    const blank = identitySlice();
    const returnsMix = isReturnsWhatIfKind(scenario.kind) ? await loadReturnsSqlMix(request, scenario) : null;
    return {
      scenario: scenario,
      window: blank,
      ytd: blank,
      lytd: blank,
      mtd: blank,
      prior: blank,
      returnsMix: returnsMix || undefined,
    };
  }

  const scoped = await requireApiTenantScope(request);
  if (!scoped.ok) return null;
  const scope = scoped.scope;
  const companyTag = scope.primary.tag;
  const sql = scopedSql(getSql() as any);
  const demoMode = await sessionDemoEnabled();
  const parsed = await parseInvoiceYearMonth(request, undefined, querySalesmanScope(scope), {
    sql: getSql() as any,
    companyTag: companyTag,
    demoMode: demoMode,
    scope: scope,
  });
  const ytd = ytdLytdWindow(parsed.year, parsed.month);
  const exec = executiveWindows(parsed.year, parsed.month);
  const prior = invoiceKpiCompare(parsed.startDate, parsed.endDate);
  const windowStart = parsed.startDate;
  const windowEnd = parsed.endDate;
  const rangeStart = earliest([
    windowStart,
    ytd.ytdStart,
    ytd.lytdStart,
    exec.mtdStart,
    prior.priorStart,
  ]);
  const rangeEnd = latest([windowEnd, ytd.ytdEnd, ytd.lytdEnd, exec.mtdEnd, prior.priorEnd]);
  const salesman = parsed.salesman;
  const branch = parsed.branch;
  const productLine = parsed.productLine;
  const priceGroup = parsed.priceGroup;

  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${windowStart}::date AND ${windowEnd}::date THEN h.sales_amt ELSE 0 END), 0) as window_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${windowStart}::date AND ${windowEnd}::date THEN h.gp_amt ELSE 0 END), 0) as window_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN h.sales_amt ELSE 0 END), 0) as ytd_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.ytdStart}::date AND ${ytd.ytdEnd}::date THEN h.gp_amt ELSE 0 END), 0) as ytd_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN h.sales_amt ELSE 0 END), 0) as lytd_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytd.lytdStart}::date AND ${ytd.lytdEnd}::date THEN h.gp_amt ELSE 0 END), 0) as lytd_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${exec.mtdStart}::date AND ${exec.mtdEnd}::date THEN h.sales_amt ELSE 0 END), 0) as mtd_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${exec.mtdStart}::date AND ${exec.mtdEnd}::date THEN h.gp_amt ELSE 0 END), 0) as mtd_gp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prior.priorStart}::date AND ${prior.priorEnd}::date THEN h.sales_amt ELSE 0 END), 0) as prior_sales,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prior.priorStart}::date AND ${prior.priorEnd}::date THEN h.gp_amt ELSE 0 END), 0) as prior_gp
    FROM (
      SELECT
        h.inv_date::date as inv_date,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales_amt,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp_amt
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${rangeStart}::date AND ${rangeEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    ) h
  `;

  const row = rows[0] || {};
  return {
    scenario: scenario,
    window: sliceFromBook(num(row.window_sales), num(row.window_gp), scenario),
    ytd: sliceFromBook(num(row.ytd_sales), num(row.ytd_gp), scenario),
    lytd: sliceFromBook(num(row.lytd_sales), num(row.lytd_gp), scenario),
    mtd: sliceFromBook(num(row.mtd_sales), num(row.mtd_gp), scenario),
    prior: sliceFromBook(num(row.prior_sales), num(row.prior_gp), scenario),
  };
}
