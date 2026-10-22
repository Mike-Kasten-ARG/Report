import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../../lib/scope-sql";
import { getSql } from "../../../lib/db";
import { parseYearMonthForApi } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateMarginLeak } from "../../../lib/whatIf/restate";
import {
  MARGIN_LEAK_CUSTOMER_LIMIT,
  MARGIN_LEAK_FORMULAS,
  MARGIN_LEAK_INVOICE_LIMIT,
  houseGpRatio,
  marginLeakDashWindows,
  parseMarginLeakCompare,
  rankMarginLeakInvoices,
  shapeMarginLeakCustomers,
  shapeMarginLeakHouse,
  shapeMarginLeakInvoice,
  type MarginLeakInvoiceRow,
} from "../../../lib/invoiceDashMarginLeak";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Invoice Dash margin leak: header-only nte_invoice_h.
 * Freight = GREATEST(0, freight_cost − frt); blank cost → 0.
 * Discount = GREATEST(0, −misc_chg). No disc$ column; UNIT.PR is C-price, not used.
 * Cost = GREATEST(0, mdse × house GP% − gp_dollar) for that window.
 * Warehouse tables stay read-only.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const { searchParams } = new URL(request.url);
    const parsed = await parseYearMonthForApi(request, undefined, querySalesmanScope(scope), scope.primary.tag, scope);
    const compare = parseMarginLeakCompare(searchParams.get("compare"));
    const windows = marginLeakDashWindows(compare, parsed.year, parsed.month);
    const sql = scopedSql(getSql() as any);
    const salesman = parsed.salesman;
    const branch = parsed.branch;
    const productLine = parsed.productLine;
    const priceGroup = parsed.priceGroup;
    const currentStart = windows.currentStart;
    const currentEnd = windows.currentEnd;
    const priorStart = windows.priorStart;
    const priorEnd = windows.priorEnd;

    const houseBaseRows = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_cur,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_prior,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as cost_cur,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as cost_prior,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as gp_cur,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as gp_prior,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as freight_cur,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as freight_prior,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as discount_cur,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as discount_prior,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices_cur,
        COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as invoices_prior
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND ${nteScopeFrag("h", scope)}
        AND h.inv_date IS NOT NULL
        AND (
          h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
          OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
        )
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND ${nteTenantFrag("ddim", scope)}
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
    `;

    const houseBase = (Array.isArray(houseBaseRows) && houseBaseRows[0]) || {};
    const houseGpRatioCur = houseGpRatio(Number(houseBase.gp_cur) || 0, Number(houseBase.sales_cur) || 0);
    const houseGpRatioPrior = houseGpRatio(Number(houseBase.gp_prior) || 0, Number(houseBase.sales_prior) || 0);

    const [costHouseRows, invoiceRows, customerRows] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0))) ELSE 0 END), 0) as cost_leak_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioPrior}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0))) ELSE 0 END), 0) as cost_leak_prior,
          COUNT(*) FILTER (
            WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
              AND (
                GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))
                + GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0))
                + GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)))
              ) > 0
          ) as leak_invoices_cur,
          COUNT(*) FILTER (
            WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
              AND (
                GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))
                + GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0))
                + GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioPrior}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)))
              ) > 0
          ) as leak_invoices_prior
        FROM public.nte_invoice_h h
        WHERE 1=1
          AND ${nteScopeFrag("h", scope)}
          AND h.inv_date IS NOT NULL
          AND (
            h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
            OR h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date
          )
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d ddim
            WHERE ddim."INVOICE#" = h.invoice_num
            AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
            AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
              AND ${nteTenantFrag("ddim", scope)}
              AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
              AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
          ))
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.invoice,
          x.inv_date,
          x.cust,
          x.name,
          x.salesman,
          x.freight_leak,
          x.discount_leak,
          x.cost_leak,
          x.total_damage,
          x.sales,
          x.cost,
          x.gp
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as invoice,
            TO_CHAR(h.inv_date::date, 'YYYY-MM-DD') as inv_date,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) as freight_leak,
            GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0)) as discount_leak,
            GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0))) as cost_leak,
            GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))
              + GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0))
              + GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0))) as total_damage,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0) as cost,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)) as gp
          FROM public.nte_invoice_h h
          WHERE 1=1
            AND ${nteScopeFrag("h", scope)}
            AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND ${nteTenantFrag("ddim", scope)}
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
        ) x
        WHERE x.total_damage > 0
        ORDER BY x.total_damage DESC, x.invoice ASC
        LIMIT ${MARGIN_LEAK_INVOICE_LIMIT}
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.invoices,
          x.freight_leak,
          x.discount_leak,
          x.cost_leak,
          x.total_damage,
          x.sales,
          x.cost,
          x.gp
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown'))) as name,
            COUNT(*) as invoices,
            COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))), 0) as freight_leak,
            COALESCE(SUM(GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0))), 0) as discount_leak,
            COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)))), 0) as cost_leak,
            COALESCE(SUM(
              GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))
              + GREATEST(0, -COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.misc_chg), ',', ''), ' ', ''), '')::numeric, 0))
              + GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) * ${houseGpRatioCur}::numeric - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)))
            ), 0) as total_damage,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0)), 0) as cost,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_cost), ',', ''), ' ', ''), '')::numeric, 0))), 0) as gp
          FROM public.nte_invoice_h h
          WHERE 1=1
            AND ${nteScopeFrag("h", scope)}
            AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
              SELECT 1 FROM public.nte_invoice_d ddim
              WHERE ddim."INVOICE#" = h.invoice_num
              AND TRIM(ddim.tenant_id::text) = TRIM(h.tenant_id::text)
              AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
                AND ${nteTenantFrag("ddim", scope)}
                AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
                AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
            ))
          GROUP BY TRIM(h.tenant_id::text), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')
        ) x
        WHERE x.total_damage > 0
        ORDER BY x.total_damage DESC, x.name ASC
        LIMIT ${MARGIN_LEAK_CUSTOMER_LIMIT}
      `,
    ]);

    const costHouse = (Array.isArray(costHouseRows) && costHouseRows[0]) || {};
    const house = shapeMarginLeakHouse(
      {
        freightLeak: houseBase.freight_cur,
        discountLeak: houseBase.discount_cur,
        costLeak: costHouse.cost_leak_cur,
        sales: houseBase.sales_cur,
        cost: houseBase.cost_cur,
        gp: houseBase.gp_cur,
        houseGpPct: houseGpRatioCur * 100,
        invoices: houseBase.invoices_cur,
        invoicesWithLeak: costHouse.leak_invoices_cur,
      },
      {
        freightLeak: houseBase.freight_prior,
        discountLeak: houseBase.discount_prior,
        costLeak: costHouse.cost_leak_prior,
        sales: houseBase.sales_prior,
        cost: houseBase.cost_prior,
        gp: houseBase.gp_prior,
        houseGpPct: houseGpRatioPrior * 100,
        invoices: houseBase.invoices_prior,
        invoicesWithLeak: costHouse.leak_invoices_prior,
      }
    );

    const payload = {
      compare: windows.compare,
      windows: windows,
      formulas: MARGIN_LEAK_FORMULAS,
      house: house,
      invoices: rankMarginLeakInvoices(
        (Array.isArray(invoiceRows) ? invoiceRows : []).reduce(function (
          out: MarginLeakInvoiceRow[],
          src: Record<string, unknown>
        ) {
          const row = shapeMarginLeakInvoice(src);
          if (row) out.push(attachTenantFields(scope, String(src.tenant_tag || ""), row) as MarginLeakInvoiceRow);
          return out;
        }, [])
      ),
      customers: shapeMarginLeakCustomers(Array.isArray(customerRows) ? customerRows : []).map(function (row, i) {
        const src = (Array.isArray(customerRows) ? customerRows : [])[i] || {};
        return attachTenantFields(scope, String(src.tenant_tag || ""), row);
      }),
    };
    const scales = await loadWhatIfScales(request);
    return demoJson(scales ? restateMarginLeak(payload, scales) : payload);
  } catch (error: any) {
    return NextResponse.json(
      { error: error && error.message ? error.message : "Margin leak failed" },
      { status: 500 }
    );
  }
}
