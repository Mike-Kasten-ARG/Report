import { NextResponse } from "next/server";
import { querySalesmanScope, requireApiTenantScope } from "../../../lib/tenant-scope";
import { attachTenantFields, nteScopeFrag, nteTenantFrag, scopedSql } from "../../../lib/scope-sql";
import { getSql } from "../../../lib/db";
import { parseYearMonthForApi } from "../../../lib/demo/resolveIdentityFilter";
import { demoJson } from "../../../lib/demo/session";
import { loadWhatIfScales } from "../../../lib/whatIf/loadScales";
import { restateFreight } from "../../../lib/whatIf/restate";
import {
  FREIGHT_CUSTOMER_LIMIT,
  FREIGHT_EATER_LIMIT,
  FREIGHT_SHIPVIA_LIMIT,
  freightDashWindows,
  parseFreightCompare,
  rankFreightEaters,
  shapeFreightCustomers,
  shapeFreightEater,
  shapeFreightHouse,
  shapeFreightShipVias,
  type FreightEaterRow,
} from "../../../lib/invoiceDashFreight";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Invoice Dash freight pack: header-only nte_invoice_h.
 * frt = billed, freight_cost = cost (often blank). Damage = GREATEST(0, cost − billed).
 * Warehouse tables stay read-only.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const scope = scoped.scope;
    const { searchParams } = new URL(request.url);
    const parsed = await parseYearMonthForApi(request, undefined, querySalesmanScope(scope), scope.primary.tag, scope);
    const compare = parseFreightCompare(searchParams.get("compare"));
    const windows = freightDashWindows(compare, parsed.year, parsed.month);
    const sql = scopedSql(getSql() as any);
    const salesman = parsed.salesman;
    const branch = parsed.branch;
    const productLine = parsed.productLine;
    const priceGroup = parsed.priceGroup;
    const currentStart = windows.currentStart;
    const currentEnd = windows.currentEnd;
    const priorStart = windows.priorStart;
    const priorEnd = windows.priorEnd;

    const [houseRows, eaterRows, customerRows, shipViaRows] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as billed_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as billed_prior,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as cost_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as cost_prior,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as damage_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) ELSE 0 END), 0) as damage_prior,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as sales_prior,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp_cur,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) ELSE 0 END), 0) as gp_prior,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date) as invoices_cur,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date) as invoices_prior,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${currentStart}::date AND ${currentEnd}::date AND NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '') IS NOT NULL) as cost_invoices_cur,
          COUNT(*) FILTER (WHERE h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date AND NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '') IS NOT NULL) as cost_invoices_prior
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
          x.ship_via,
          x.freight_billed,
          x.freight_cost,
          x.damage,
          x.gp,
          x.sales
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as invoice,
            TO_CHAR(h.inv_date::date, 'YYYY-MM-DD') as inv_date,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown')) as name,
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') as ship_via,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0) as freight_billed,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) as freight_cost,
            GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)) as damage,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales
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
        WHERE x.damage > 0
        ORDER BY x.damage DESC, x.invoice ASC
        LIMIT ${FREIGHT_EATER_LIMIT}
      `,
      sql`
        SELECT
          x.tenant_tag,
          x.cust,
          x.name,
          x.invoices,
          x.freight_billed,
          x.freight_cost,
          x.damage,
          x.gp,
          x.sales
        FROM (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
            MAX(COALESCE(NULLIF(TRIM(h.cust_nm), ''), COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown'))) as name,
            COUNT(*) as invoices,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as freight_billed,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0)), 0) as freight_cost,
            COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))), 0) as damage,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0)), 0) as gp,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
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
        WHERE x.damage > 0
        ORDER BY x.damage DESC, x.name ASC
        LIMIT ${FREIGHT_CUSTOMER_LIMIT}
      `,
      sql`
        SELECT
          x.ship_via,
          x.invoices,
          x.freight_billed,
          x.freight_cost,
          x.damage,
          x.gp,
          x.sales
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown') as ship_via,
            COUNT(*) as invoices,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as freight_billed,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0)), 0) as freight_cost,
            COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.freight_cost), ',', ''), ' ', ''), '')::numeric, 0) - COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.frt), ',', ''), ' ', ''), '')::numeric, 0))), 0) as damage,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, NULLIF(REPLACE(REPLACE(TRIM(h.gp_dollar), ',', ''), ' ', ''), '')::numeric, 0)), 0) as gp,
            COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales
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
          GROUP BY COALESCE(NULLIF(TRIM(h.svia_desc), ''), NULLIF(TRIM(h.shpvia), ''), 'Unknown')
        ) x
        WHERE x.damage > 0
        ORDER BY x.damage DESC, x.ship_via ASC
        LIMIT ${FREIGHT_SHIPVIA_LIMIT}
      `,
    ]);

    const houseRow = (Array.isArray(houseRows) && houseRows[0]) || {};
    const house = shapeFreightHouse(
      {
        freightBilled: houseRow.billed_cur,
        freightCost: houseRow.cost_cur,
        underRecovery: houseRow.damage_cur,
        sales: houseRow.sales_cur,
        gp: houseRow.gp_cur,
        invoices: houseRow.invoices_cur,
        invoicesWithCost: houseRow.cost_invoices_cur,
      },
      {
        freightBilled: houseRow.billed_prior,
        freightCost: houseRow.cost_prior,
        underRecovery: houseRow.damage_prior,
        sales: houseRow.sales_prior,
        gp: houseRow.gp_prior,
        invoices: houseRow.invoices_prior,
        invoicesWithCost: houseRow.cost_invoices_prior,
      }
    );

    const payload = {
      compare: windows.compare,
      windows: windows,
      house: house,
      eaters: rankFreightEaters(
        (Array.isArray(eaterRows) ? eaterRows : []).reduce(function (out: FreightEaterRow[], src: Record<string, unknown>) {
          const row = shapeFreightEater(src);
          if (row) out.push(attachTenantFields(scope, String(src.tenant_tag || ""), row) as FreightEaterRow);
          return out;
        }, [])
      ),
      customers: shapeFreightCustomers(Array.isArray(customerRows) ? customerRows : []).map(function (row, i) {
        const src = (Array.isArray(customerRows) ? customerRows : [])[i] || {};
        return attachTenantFields(scope, String(src.tenant_tag || ""), row);
      }),
      shipVia: shapeFreightShipVias(Array.isArray(shipViaRows) ? shipViaRows : []),
    };
    const scales = await loadWhatIfScales(request);
    return demoJson(scales ? restateFreight(payload, scales) : payload);
  } catch (error: any) {
    return NextResponse.json({ error: error && error.message ? error.message : "Freight failed" }, { status: 500 });
  }
}
