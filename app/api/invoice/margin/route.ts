import { getSql } from "../../../lib/db";
import { parseYearMonthForApi } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { executiveWindows, ytdLytdWindow } from "../../../lib/years";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../../lib/scope-sql";
import { scaleGp, scaleMoney } from "../../../lib/whatIf/apply";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import type { WhatIfScales } from "../../../lib/whatIf/loadScales";
import { internalErrorResponse } from "../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function num(value: unknown) {
  return Number(value) || 0;
}

function moneyPct(gp: number, sales: number) {
  if (!sales) return 0;
  return Math.round((gp / sales) * 10000) / 100;
}

function trendLabel(current: number, previous: number, vsLabel: string) {
  if (previous <= 0) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  }
  const pct = ((current - previous) / previous) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    text: `${rounded >= 0 ? "+" : ""}${rounded}% vs ${vsLabel}`,
    up: rounded >= 0,
  };
}

function ptsLabel(current: number, previous: number, vsLabel: string, priorSales: number) {
  if (priorSales <= 0) {
    return { text: undefined as string | undefined, up: undefined as boolean | undefined };
  }
  const pts = Math.round((current - previous) * 10) / 10;
  return {
    text: `${pts >= 0 ? "+" : ""}${pts} pts vs ${vsLabel}`,
    up: pts >= 0,
  };
}

function mapCustomer(row: any, scales?: WhatIfScales | null) {
  let sales = num(row.sales);
  let margin = num(row.gp);
  let marginLy = num(row.gp_ly);
  let marginPct = num(row.gp_pct) || moneyPct(margin, sales);
  if (scales) {
    const actualSales = sales;
    sales = scaleMoney(actualSales, scales.ytd.salesFactor);
    margin = scaleGp(actualSales, margin, scales.ytd);
    marginLy = scaleGp(0, marginLy, scales.lytd);
    marginPct = moneyPct(margin, sales);
  }
  return {
    cust: String(row.cust || "").trim(),
    name: String(row.name || "").trim() || String(row.cust || "").trim() || "Unknown",
    sales: sales,
    margin: margin,
    marginPct: marginPct,
    marginLy: marginLy,
    drop: Math.round((margin - marginLy) * 100) / 100,
  };
}

function mapProduct(row: any, scales?: WhatIfScales | null) {
  let sales = num(row.sales);
  let margin = num(row.gp);
  let marginLy = num(row.gp_ly);
  let marginPct = num(row.gp_pct) || moneyPct(margin, sales);
  if (scales) {
    const actualSales = sales;
    sales = scaleMoney(actualSales, scales.ytd.salesFactor);
    margin = scaleGp(actualSales, margin, scales.ytd);
    marginLy = scaleGp(0, marginLy, scales.lytd);
    marginPct = moneyPct(margin, sales);
  }
  return {
    product: String(row.product || "").trim() || "Unknown",
    description: String(row.description || "").trim(),
    sales: sales,
    margin: margin,
    marginPct: marginPct,
    marginLy: marginLy,
    drop: Math.round((margin - marginLy) * 100) / 100,
  };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const companyTag = scope.primary.tag;
    const sql = scopedSql(getSql() as any);
    const { salesman, branch, year, month, productLine, priceGroup, product, productTenant } =
      await parseYearMonthForApi(
        request,
        undefined,
        querySalesmanScope(scope),
        companyTag,
        scope
      );
    const ytd = ytdLytdWindow(year, month);
    const exec = executiveWindows(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const mtdStart = exec.mtdStart;
    const mtdEnd = exec.mtdEnd;
    const vsLabel = ytd.vsLabel;
    const compareYear = ytd.compareYear;
    const priorYear = ytd.priorYear;

    const [
      totals,
      monthlyRows,
      topCustomerRows,
      bottomCustomerRows,
      topProductRows,
      bottomProductRows,
      customerDropRows,
      productDropRows,
    ] = await Promise.all([
      product
        ? sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as margin_ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as margin_lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${mtdStart}::date AND ${mtdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_mtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${mtdStart}::date AND ${mtdEnd}::date THEN COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          ) ELSE 0 END), 0) as margin_mtd
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND ${nteTenantFrag("d", scope)}
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          AND (
            ${product}::text IS NULL
            OR (
              (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
              AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
            )
          )
      `
        : sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as margin_ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as margin_lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${mtdStart}::date AND ${mtdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_mtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${mtdStart}::date AND ${mtdEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as margin_mtd
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND ${nteScopeFrag("h", scope)}
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL AND ${product}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("ddim", scope)}
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(ddim.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(ddim."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ))
      `,
      product
        ? sql`
        SELECT
          TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
          COALESCE(SUM(COALESCE(
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
            NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
            0
          )), 0) as margin
        FROM public.nte_invoice_d d
        INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
        WHERE 1=1
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND ${nteTenantFrag("d", scope)}
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
          AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          AND (
            ${product}::text IS NULL
            OR (
              (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
              AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
            )
          )
        GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
        ORDER BY month ASC
      `
        : sql`
        SELECT
          TO_CHAR(h.inv_date::date, 'YYYY-MM') as month,
          COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric), 0) as sales,
          COALESCE(SUM(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric), 0) as margin
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND ${nteScopeFrag("h", scope)}
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL AND ${product}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("ddim", scope)}
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(ddim.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(ddim."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ))
        GROUP BY TO_CHAR(h.inv_date::date, 'YYYY-MM')
        ORDER BY month ASC
      `,
      product
        ? sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp DESC NULLS LAST, x.sales DESC
        LIMIT 10
      `
        : sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
            FROM public.nte_invoice_h h
            WHERE 1=1
              AND ${nteScopeFrag("h", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL AND ${product}::text IS NULL) OR EXISTS (
                SELECT 1 FROM public.nte_invoice_d ddim
                WHERE ddim."INVOICE#" = h.invoice_num
                AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                  AND ${nteTenantFrag("ddim", scope)}
                  AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                  AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                  AND (
                    ${product}::text IS NULL
                    OR (
                      (${productTenant}::text = '' OR LOWER(TRIM(ddim.tenant_id::text)) = LOWER(${productTenant}))
                      AND LOWER(COALESCE(NULLIF(TRIM(ddim."PROD"), ''), 'Unknown')) = LOWER(${product})
                    )
                  )
              ))
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp DESC NULLS LAST, x.sales DESC
        LIMIT 10
      `,
      product
        ? sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp ASC NULLS LAST, x.sales ASC
        LIMIT 10
      `
        : sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
            FROM public.nte_invoice_h h
            WHERE 1=1
              AND ${nteScopeFrag("h", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL AND ${product}::text IS NULL) OR EXISTS (
                SELECT 1 FROM public.nte_invoice_d ddim
                WHERE ddim."INVOICE#" = h.invoice_num
                AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                  AND ${nteTenantFrag("ddim", scope)}
                  AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                  AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                  AND (
                    ${product}::text IS NULL
                    OR (
                      (${productTenant}::text = '' OR LOWER(TRIM(ddim.tenant_id::text)) = LOWER(${productTenant}))
                      AND LOWER(COALESCE(NULLIF(TRIM(ddim."PROD"), ''), 'Unknown')) = LOWER(${product})
                    )
                  )
              ))
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp ASC NULLS LAST, x.sales ASC
        LIMIT 10
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.product,
          x.description,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.product,
            MAX(line.description) as description,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(d.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as description,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.product
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp DESC NULLS LAST, x.sales DESC
        LIMIT 10
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.product,
          x.description,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.product,
            MAX(line.description) as description,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(d.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as description,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.product
        ) x
        WHERE x.sales <> 0 OR x.gp <> 0
        ORDER BY x.gp ASC NULLS LAST, x.sales ASC
        LIMIT 10
      `,
      product
        ? sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE (x.gp - x.gp_ly) < 0
        ORDER BY (x.gp - x.gp_ly) ASC NULLS LAST
        LIMIT 8
      `
        : sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.cust,
            MAX(line.name) as name,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(h.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
              COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
            FROM public.nte_invoice_h h
            WHERE 1=1
              AND ${nteScopeFrag("h", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL AND ${product}::text IS NULL) OR EXISTS (
                SELECT 1 FROM public.nte_invoice_d ddim
                WHERE ddim."INVOICE#" = h.invoice_num
                AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
                AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                  AND ${nteTenantFrag("ddim", scope)}
                  AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                  AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
                  AND (
                    ${product}::text IS NULL
                    OR (
                      (${productTenant}::text = '' OR LOWER(TRIM(ddim.tenant_id::text)) = LOWER(${productTenant}))
                      AND LOWER(COALESCE(NULLIF(TRIM(ddim."PROD"), ''), 'Unknown')) = LOWER(${product})
                    )
                  )
              ))
          ) line
          GROUP BY line.tenant_tag, line.cust
        ) x
        WHERE (x.gp - x.gp_ly) < 0
        ORDER BY (x.gp - x.gp_ly) ASC NULLS LAST
        LIMIT 8
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.product,
          x.description,
          x.sales,
          x.gp,
          x.gp_ly,
          CASE WHEN x.sales <> 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE 0 END as gp_pct
        FROM (
          SELECT
            line.tenant_tag,
            line.product,
            MAX(line.description) as description,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
            COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp_ly
          FROM (
            SELECT
              TRIM(d.tenant_id::text) as tenant_tag,
              COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as product,
              COALESCE(NULLIF(TRIM(d."PROD.DESC"), ''), '') as description,
              h.inv_date::date as inv_date,
              COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as sales,
              COALESCE(
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric,
                NULLIF(REPLACE(REPLACE(TRIM(d."LINE.GP$"), ',', ''), ' ', ''), '')::numeric,
                0
              ) as gp
            FROM public.nte_invoice_d d
            INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND ${nteScopeFrag("h", scope)}
            WHERE 1=1
            AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("d", scope)}
              AND h.inv_date IS NOT NULL
              AND h.inv_date::date BETWEEN ${lytdStart}::date AND ${ytdEnd}::date
              AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
              AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
              AND (
                ${product}::text IS NULL
                OR (
                  (${productTenant}::text = '' OR LOWER(TRIM(d.tenant_id::text)) = LOWER(${productTenant}))
                  AND LOWER(COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')) = LOWER(${product})
                )
              )
          ) line
          GROUP BY line.tenant_tag, line.product
        ) x
        WHERE (x.gp - x.gp_ly) < 0
        ORDER BY (x.gp - x.gp_ly) ASC NULLS LAST
        LIMIT 8
      `,
    ]);

    const row = totals[0] || {};
    const scales = await loadWhatIfScales(request);
    let salesYtd = num(row.sales_ytd);
    let salesLytd = num(row.sales_lytd);
    let marginYtd = num(row.margin_ytd);
    let marginLytd = num(row.margin_lytd);
    let salesMtd = num(row.sales_mtd);
    let marginMtd = num(row.margin_mtd);
    if (scales) {
      const actualYtd = salesYtd;
      const actualLytd = salesLytd;
      const actualMtd = salesMtd;
      salesYtd = scaleMoney(actualYtd, scales.ytd.salesFactor);
      marginYtd = scaleGp(actualYtd, marginYtd, scales.ytd);
      salesLytd = scaleMoney(actualLytd, scales.lytd.salesFactor);
      marginLytd = scaleGp(actualLytd, marginLytd, scales.lytd);
      salesMtd = scaleMoney(actualMtd, scales.mtd.salesFactor);
      marginMtd = scaleGp(actualMtd, marginMtd, scales.mtd);
    }
    const marginPctYtd = moneyPct(marginYtd, salesYtd);
    const marginPctLytd = moneyPct(marginLytd, salesLytd);
    const marginPctMtd = moneyPct(marginMtd, salesMtd);
    const gpTrend = trendLabel(marginYtd, marginLytd, vsLabel);
    const pctTrend = ptsLabel(marginPctYtd, marginPctLytd, vsLabel, salesLytd);

    const monthly = monthlyRows.map((m: any) => {
      let sales = num(m.sales);
      let margin = num(m.margin);
      if (scales) {
        const actualSales = sales;
        sales = scaleMoney(actualSales, scales.ytd.salesFactor);
        margin = scaleGp(actualSales, margin, scales.ytd);
      }
      return {
        month: String(m.month || ""),
        sales: sales,
        margin: margin,
        marginPct: moneyPct(margin, sales),
      };
    });

    const topCustomers = topCustomerRows.map(function (row: any) {
      return attachTenantFields(scope, String(row.tenant_tag || ""), mapCustomer(row, scales));
    });
    const bottomCustomers = bottomCustomerRows.map(function (row: any) {
      return attachTenantFields(scope, String(row.tenant_tag || ""), mapCustomer(row, scales));
    });
    const topProducts = topProductRows.map(function (row: any) {
      return attachTenantFields(scope, String(row.tenant_tag || ""), mapProduct(row, scales));
    });
    const bottomProducts = bottomProductRows.map(function (row: any) {
      return attachTenantFields(scope, String(row.tenant_tag || ""), mapProduct(row, scales));
    });

    const needsAttention: {
      kind: string;
      key: string;
      name: string;
      detail: string;
      sales: number;
      margin: number;
      marginLy: number;
      marginPct: number;
      drop: number;
    }[] = [];
    for (let i = 0; i < customerDropRows.length; i++) {
      const mapped = mapCustomer(customerDropRows[i], scales);
      needsAttention.push({
        kind: "customer",
        key: mapped.cust,
        name: mapped.name,
        detail: mapped.cust,
        sales: mapped.sales,
        margin: mapped.margin,
        marginLy: mapped.marginLy,
        marginPct: mapped.marginPct,
        drop: mapped.drop,
      });
    }
    for (let i = 0; i < productDropRows.length; i++) {
      const mapped = mapProduct(productDropRows[i], scales);
      needsAttention.push({
        kind: "product",
        key: mapped.product,
        name: mapped.product,
        detail: mapped.description,
        sales: mapped.sales,
        margin: mapped.margin,
        marginLy: mapped.marginLy,
        marginPct: mapped.marginPct,
        drop: mapped.drop,
      });
    }
    needsAttention.sort((a, b) => a.drop - b.drop);
    const attention = needsAttention.slice(0, 12);

    return demoJson({
      vsLabel: vsLabel,
      compareYear: compareYear,
      priorYear: priorYear,
      ytdStart: ytdStart,
      ytdEnd: ytdEnd,
      lytdStart: lytdStart,
      lytdEnd: lytdEnd,
      mtdStart: mtdStart,
      mtdEnd: mtdEnd,
      salesYtd: salesYtd,
      salesLytd: salesLytd,
      marginYtd: marginYtd,
      marginLytd: marginLytd,
      marginPctYtd: marginPctYtd,
      marginPctLytd: marginPctLytd,
      salesMtd: salesMtd,
      marginMtd: marginMtd,
      marginPctMtd: marginPctMtd,
      marginTrend: gpTrend.text,
      marginTrendUp: gpTrend.up,
      marginPctTrend: pctTrend.text,
      marginPctTrendUp: pctTrend.up,
      monthly: monthly,
      topCustomers: topCustomers,
      bottomCustomers: bottomCustomers,
      topProducts: topProducts,
      bottomProducts: bottomProducts,
      needsAttention: attention,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "invoice/margin");
  }
}
