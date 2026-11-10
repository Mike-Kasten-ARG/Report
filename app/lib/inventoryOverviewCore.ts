// @ts-nocheck
import { getSql } from "./db";
import { DEMAND_WEEKS, DEMAND_TYPE_NOTE } from "./inventoryQuery";
import { skuInventoryRatios } from "./inventoryRatios";
import { resolveScopedTenantTags } from "./tenantScopeQuery";
import {
  fillAndSortDemandSeries,
  groupWarehouseDonut,
  INV_VALUE_DEDUP_SQL,
  normalizeWarehouseKey,
  normalizeWeekIso,
} from "./inventoryPresent";

export { INV_VALUE_DEDUP_SQL };

/** Nested REPLACE is far cheaper than REGEXP_REPLACE on every inventory / invoice row. */
export const INV_CORE_MONEY_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export const INV_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesCountDistinct: false,
  usesCreateIndex: false,
  hydratesWarehouseCells: false,
  dedupesValueByProd: true,
  scansAllInvoiceDForAttributes: false,
  invDatePredicate: "h.inv_date::date",
  money: INV_CORE_MONEY_SQL,
  demandWeeks: DEMAND_WEEKS,
};

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isoDay(value: unknown) {
  return normalizeWeekIso(value);
}

const WHSE = ["01", "02", "03", "04", "05", "06", "07", "08"];

/**
 * First-paint Inventory Overview: company-grain SUMs only.
 * No SKU hydrate, no status dump, no all-time invoice detail GROUP BY.
 */
export async function loadInventoryOverviewCore(
  companyTag?: string | null,
  scopeOpts?: { companyTag?: string | null; tenantTags?: string[] | null; tenantScope?: { tenantTags?: string[] | null } | null } | null
) {
  const sql = getSql();
  const tenantTags = resolveScopedTenantTags(Object.assign({ companyTag: companyTag }, scopeOpts || {}));
  const tag = companyTag == null ? null : String(companyTag);
  const [stockRows, weekRows] = await Promise.all([
    sql`
      SELECT
        COALESCE(SUM(
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."01_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."02_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."03_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."04_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."05_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."06_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."07_oh"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."08_oh"), ',', ''), ' ', ''), '')::numeric, 0)
        ), 0) as total_oh,
        COALESCE(SUM(
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."01_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."02_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."03_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."04_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."05_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."06_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."07_stock_value"), ',', ''), ' ', ''), '')::numeric, 0) +
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."08_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)
        ), 0) as total_value,
        COUNT(*)::numeric as product_count,
        MAX(v.loaded_at) as as_of,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."01_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh01,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."02_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh02,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."03_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh03,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."04_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh04,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."05_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh05,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."06_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh06,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."07_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh07,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."08_oh"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh08,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."01_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val01,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."02_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val02,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."03_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val03,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."04_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val04,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."05_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val05,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."06_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val06,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."07_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val07,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v."08_stock_value"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as val08
      FROM (
        SELECT DISTINCT ON (TRIM(v.tenant_id::text), TRIM(v.prod_num))
          v.*
        FROM public.nte_inventory_value v
        WHERE TRIM(v.tenant_id::text) = ANY(${tenantTags}::text[])
        ORDER BY TRIM(v.tenant_id::text), TRIM(v.prod_num), v.loaded_at DESC NULLS LAST
      ) v
    `,
    sql`
      SELECT
        date_trunc('week', h.inv_date::date)::date as week,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as units,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as gp
      FROM public.nte_invoice_d d
      JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${DEMAND_WEEKS * 7}))::date
        AND h.inv_date::date < (CURRENT_DATE + INTERVAL '1 day')
      GROUP BY 1
      ORDER BY week
    `,
  ]);

  const stock = stockRows[0] || {};
  const totalValue = num(stock.total_value);
  const totalOnHand = num(stock.total_oh);
  let sales12w = 0;
  let gp12w = 0;
  const rawDemand: { week: string; units: number; sales: number }[] = [];
  for (let i = 0; i < weekRows.length; i++) {
    const week = isoDay(weekRows[i].week);
    const units = num(weekRows[i].units);
    const sales = num(weekRows[i].sales);
    sales12w += sales;
    gp12w += num(weekRows[i].gp);
    if (week) rawDemand.push({ week: week, units: units, sales: sales });
  }
  const demandSeries = fillAndSortDemandSeries(rawDemand);
  const ratios = skuInventoryRatios({ sales12w: sales12w, gp12w: gp12w, inventoryValue: totalValue });

  const warehouseCells = WHSE.map((code) => ({
    warehouse: normalizeWarehouseKey(code),
    oh: num(stock["oh" + code]),
    value: num(stock["val" + code]),
  }));
  const onHandByWarehouse = groupWarehouseDonut(warehouseCells, "oh");
  const valueByWarehouse = groupWarehouseDonut(warehouseCells, "value");

  const asOfRaw = stock.as_of;
  const asOf =
    asOfRaw instanceof Date && !isNaN(asOfRaw.getTime())
      ? asOfRaw.toISOString()
      : asOfRaw == null
        ? null
        : String(asOfRaw);

  return {
    partial: "core",
    asOf: asOf,
    ruleNote:
      "Inventory is a current snapshot. Uniform vs Variable comes from the last 12 weeks of shipments: Variable when peak is at least 3× average or sales landed in 3 or fewer weeks. " +
      DEMAND_TYPE_NOTE,
    kpis: {
      totalValue: totalValue,
      productCount: num(stock.product_count),
      totalOnHand: totalOnHand,
      gmroi: ratios.gmroi,
      gmroiInfinite: ratios.gmroiInfinite,
      turns: ratios.turns,
      turnsInfinite: ratios.turnsInfinite,
    },
    demandSeries: demandSeries,
    cover: [],
    revenueByRank: [],
    valueByRank: [],
    turnoverByRank: [],
    gmroiByRank: [],
    onHandByWarehouse: onHandByWarehouse,
    valueByWarehouse: valueByWarehouse,
    topOh: [],
    topValue: [],
    catalogs: {
      ranks: [],
      warehouses: onHandByWarehouse.map((row) => row.label).concat(valueByWarehouse.map((row) => row.label)).filter(function (label, idx, all) {
        return all.indexOf(label) === idx;
      }),
      lines: [],
      priceGroups: [],
      vendors: [],
      products: [],
      demandTypes: ["Uniform Demand", "Variable Demand", "No Demand"],
    },
  };
}
