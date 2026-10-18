// @ts-nocheck
import { getSql } from "./db";
import {
  COVER_WEEKS,
  DEMAND_WEEKS,
  DONUT_SLICE_MAX,
  LACKING_RULE,
  GMROI_RULE,
  DEMAND_RULE,
  DEMAND_TYPE_NOTE,
  demandTypeOf,
  groupTopN,
  matchesList,
  type InventoryQuery,
} from "./inventoryQuery";
import { skuInventoryRatios, annualizedTurns, annualizedGmroi } from "./inventoryRatios";
import {
  compareNullableNumber,
  fillAndSortDemandSeries,
  groupWarehouseDonut,
  normalizeWarehouseKey,
  normalizeWeekIso,
  warehouseMatches,
} from "./inventoryPresent";
import { isCombinedScope, masterKey, tenantCacheKeyFrom, tenantTagOf, tenantTagsFrom, withTenantField } from "./tenantScopeQuery";
import type { TenantScope } from "./tenant-scope";

export { COVER_WEEKS, DEMAND_WEEKS, DONUT_SLICE_MAX, LACKING_RULE, GMROI_RULE, DEMAND_RULE, DEMAND_TYPE_NOTE };

export type WarehouseCell = {
  tenant?: string;
  prod: string;
  warehouse: string;
  oh: number;
  value: number;
  unitCost: number;
  onPo: number;
  inbound: number;
  outbound: number;
  committed: number;
  avail: number;
  whseRank: string;
  overallRank: string;
  /** Per-warehouse demand when the extract has it. Company rollup lives on ProductMeta. */
  avgWeekly?: number;
};

export type ProductMeta = {
  tenant?: string;
  prod: string;
  productLine: string;
  priceGroup: string;
  vendor: string;
  overallRank: string;
  avgWeekly: number;
  peakWeekly: number;
  weeksSold: number;
  revenue12w: number;
  gp12w: number;
  units12w: number;
  demandType: string;
};

export type WeeklyPoint = {
  tenant?: string;
  prod: string;
  week: string;
  units: number;
  sales: number;
  gp: number;
};

export type InventoryBundle = {
  cells: WarehouseCell[];
  products: ProductMeta[];
  weekly: WeeklyPoint[];
  asOf: string | null;
};

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function text(value: unknown, fallback: string) {
  const t = String(value == null ? "" : value).trim();
  return t || fallback;
}

function isoDay(value: unknown) {
  return normalizeWeekIso(value);
}

function maxStamp(current: string | null, next: unknown) {
  const t = String(next == null ? "" : next).trim();
  if (!t) return current;
  if (!current || t > current) return t;
  return current;
}

export function productEntityKey(row: { tenant?: string; prod: string }) {
  return masterKey(row.tenant || "", row.prod);
}

function productMap(products: ProductMeta[]) {
  const map: Record<string, ProductMeta> = {};
  for (let i = 0; i < products.length; i++) map[productEntityKey(products[i])] = products[i];
  return map;
}

function rankOf(meta: ProductMeta | undefined, cell: WarehouseCell) {
  if (meta && meta.overallRank) return meta.overallRank;
  if (cell.overallRank) return cell.overallRank;
  if (cell.whseRank) return cell.whseRank;
  return "Unranked";
}

let bundleCache: { at: number; tag: string; data: InventoryBundle } | null = null;

export async function loadInventoryBundle(
  companyTag?: string | TenantScope | null
): Promise<InventoryBundle> {
  const cacheKey = tenantCacheKeyFrom(companyTag);
  if (bundleCache && bundleCache.tag === cacheKey && Date.now() - bundleCache.at < 30000) return bundleCache.data;
  const data = await loadInventoryBundleFresh(companyTag);
  bundleCache = { at: Date.now(), tag: cacheKey, data: data };
  return data;
}

async function loadInventoryBundleFresh(
  companyTag?: string | TenantScope | null
): Promise<InventoryBundle> {
  const tags = tenantTagsFrom(companyTag);
  const sql = getSql();
  const [stockRows, statusRows, weeklyRows] = await Promise.all([
    sql`
      SELECT
        TRIM(v.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(v.prod_num), ''), 'Unknown') as prod,
        COALESCE(NULLIF(LTRIM(TRIM(w.whse_raw), '0'), ''), '0') as warehouse,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(w.oh_raw), ',', ''), ' ', ''), '')::numeric, 0) as oh,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(w.val_raw), ',', ''), ' ', ''), '')::numeric, 0) as stock_value,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(v.c2_cost_wh01), ',', ''), ' ', ''), '')::numeric, 0) as unit_cost,
        v.loaded_at
      FROM (
        SELECT DISTINCT ON (TRIM(v.tenant_id::text), TRIM(v.prod_num))
          v.*
        FROM public.nte_inventory_value v
        WHERE TRIM(v.tenant_id::text) = ANY(${tags}::text[])
        ORDER BY TRIM(v.tenant_id::text), TRIM(v.prod_num), v.loaded_at DESC NULLS LAST
      ) v
      CROSS JOIN LATERAL (
        VALUES
          ('01', v."01_oh", v."01_stock_value"),
          ('02', v."02_oh", v."02_stock_value"),
          ('03', v."03_oh", v."03_stock_value"),
          ('04', v."04_oh", v."04_stock_value"),
          ('05', v."05_oh", v."05_stock_value"),
          ('06', v."06_oh", v."06_stock_value"),
          ('07', v."07_oh", v."07_stock_value"),
          ('08', v."08_oh", v."08_stock_value")
      ) AS w(whse_raw, oh_raw, val_raw)
      WHERE TRIM(v.tenant_id::text) = ANY(${tags}::text[])
        AND (
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(w.oh_raw), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(w.val_raw), ',', ''), ' ', ''), '')::numeric, 0) <> 0
        )
    `,
    sql`
      SELECT
        TRIM(s.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(s.prod_num), ''), 'Unknown') as prod,
        CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END as warehouse,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.oh), ',', ''), ' ', ''), '')::numeric, 0) as oh,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.comm_av), ',', ''), ' ', ''), '')::numeric, 0) as committed,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.on_po), ',', ''), ' ', ''), '')::numeric, 0) as on_po,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.onst_in_av), ',', ''), ' ', ''), '')::numeric, 0) as inbound,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.onst_out_av), ',', ''), ' ', ''), '')::numeric, 0) as outbound,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.avail), ',', ''), ' ', ''), '')::numeric, 0) as avail,
        COALESCE(NULLIF(TRIM(s.whse_rank), ''), '') as whse_rank,
        COALESCE(NULLIF(TRIM(s.overall_rank), ''), '') as overall_rank,
        s.loaded_at
      FROM public.nte_inventory_status s
    
      WHERE 1=1
        AND TRIM(s.tenant_id::text) = ANY(${tags}::text[])
        AND (
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.oh), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.comm_av), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.on_po), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.onst_in_av), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.onst_out_av), ',', ''), ' ', ''), '')::numeric, 0) <> 0
          OR COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.avail), ',', ''), ' ', ''), '')::numeric, 0) <> 0
        )`,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        date_trunc('week', h.inv_date::date)::date as week,
        TRIM(d.tenant_id::text) as tenant_tag,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as units,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as sales,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as gp,
        MAX(NULLIF(TRIM(d."PROD.LINE"), '')) as product_line,
        MAX(NULLIF(TRIM(d."PRICE.GROUP"), '')) as price_group,
        MAX(COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''))) as vendor
      FROM public.nte_invoice_d d
      JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${DEMAND_WEEKS * 7}))::date
        AND h.inv_date::date < (CURRENT_DATE + INTERVAL '1 day')
      GROUP BY 1, 2, 3
      ORDER BY 2
    `,
  ]);

  let asOf: string | null = null;
  const cellMap: Record<string, WarehouseCell> = {};
  const rankByProd: Record<string, string> = {};

  function cellKey(tenant: string, prod: string, warehouse: string) {
    return masterKey(tenant, prod) + "\t" + warehouse;
  }

  function ensureCell(tenant: string, prod: string, warehouse: string) {
    const key = cellKey(tenant, prod, warehouse);
    if (!cellMap[key]) {
      cellMap[key] = {
        tenant: tenant || undefined,
        prod: prod,
        warehouse: warehouse,
        oh: 0,
        value: 0,
        unitCost: 0,
        onPo: 0,
        inbound: 0,
        outbound: 0,
        committed: 0,
        avail: 0,
        whseRank: "",
        overallRank: "",
      };
    }
    return cellMap[key];
  }

  for (let i = 0; i < stockRows.length; i++) {
    const row = stockRows[i];
    const tenant = tenantTagOf(row);
    const prod = text(row.prod, "Unknown");
    const warehouse = normalizeWarehouseKey(row.warehouse);
    const cell = ensureCell(tenant, prod, warehouse);
    const oh = num(row.oh);
    const value = num(row.stock_value);
    cell.oh = oh;
    cell.value = value;
    const cost = num(row.unit_cost);
    cell.unitCost = cost > 0 ? cost : oh > 0 ? value / oh : 0;
    asOf = maxStamp(asOf, row.loaded_at);
  }

  for (let i = 0; i < statusRows.length; i++) {
    const row = statusRows[i];
    const tenant = tenantTagOf(row);
    const prod = text(row.prod, "Unknown");
    const warehouse = normalizeWarehouseKey(row.warehouse);
    const cell = ensureCell(tenant, prod, warehouse);
    if (!cell.oh) cell.oh = num(row.oh);
    cell.onPo = num(row.on_po);
    cell.inbound = num(row.inbound);
    cell.outbound = num(row.outbound);
    cell.committed = num(row.committed);
    cell.avail = num(row.avail);
    cell.whseRank = text(row.whse_rank, "");
    cell.overallRank = text(row.overall_rank, "");
    if (cell.overallRank && !rankByProd[productEntityKey({ tenant: tenant, prod: prod })]) {
      rankByProd[productEntityKey({ tenant: tenant, prod: prod })] = cell.overallRank;
    }
    asOf = maxStamp(asOf, row.loaded_at);
  }

  const weekly: WeeklyPoint[] = [];
  const demandAcc: Record<string, { units: number; sales: number; gp: number; peak: number; weeks: number }> = {};
  const attrByProd: Record<string, { tenant: string; prod: string; productLine: string; priceGroup: string; vendor: string }> = {};
  for (let i = 0; i < weeklyRows.length; i++) {
    const row = weeklyRows[i];
    const tenant = tenantTagOf(row);
    const prod = text(row.prod, "Unknown");
    const entity = productEntityKey({ tenant: tenant, prod: prod });
    const units = num(row.units);
    const sales = num(row.sales);
    const gp = num(row.gp);
    weekly.push({ tenant: tenant || undefined, prod: prod, week: isoDay(row.week), units: units, sales: sales, gp: gp });
    if (!demandAcc[entity]) demandAcc[entity] = { units: 0, sales: 0, gp: 0, peak: 0, weeks: 0 };
    demandAcc[entity].units += units;
    demandAcc[entity].sales += sales;
    demandAcc[entity].gp += gp;
    demandAcc[entity].weeks += 1;
    if (units > demandAcc[entity].peak) demandAcc[entity].peak = units;
    if (!attrByProd[entity]) {
      attrByProd[entity] = {
        tenant: tenant,
        prod: prod,
        productLine: text(row.product_line, "Unknown"),
        priceGroup: text(row.price_group, "Unknown"),
        vendor: text(row.vendor, "Unknown"),
      };
    }
  }

  const seenProd: Record<string, boolean> = {};
  const products: ProductMeta[] = [];
  function addProduct(tenant: string, prod: string) {
    const entity = productEntityKey({ tenant: tenant, prod: prod });
    if (seenProd[entity]) return;
    seenProd[entity] = true;
    const acc = demandAcc[entity];
    const avgWeekly = acc ? acc.units / DEMAND_WEEKS : 0;
    const peakWeekly = acc ? acc.peak : 0;
    const weeksSold = acc ? acc.weeks : 0;
    const attr = attrByProd[entity];
    products.push({
      tenant: tenant || undefined,
      prod: prod,
      productLine: attr ? attr.productLine : "Unknown",
      priceGroup: attr ? attr.priceGroup : "Unknown",
      vendor: attr ? attr.vendor : "Unknown",
      overallRank: rankByProd[entity] || "Unranked",
      avgWeekly: avgWeekly,
      peakWeekly: peakWeekly,
      weeksSold: weeksSold,
      revenue12w: acc ? acc.sales : 0,
      gp12w: acc ? acc.gp : 0,
      units12w: acc ? acc.units : 0,
      demandType: demandTypeOf(avgWeekly, peakWeekly, weeksSold),
    });
  }

  const cellList: WarehouseCell[] = [];
  for (const key in cellMap) {
    if (!Object.prototype.hasOwnProperty.call(cellMap, key)) continue;
    const cell = cellMap[key];
    cellList.push(cell);
    addProduct(cell.tenant || "", cell.prod);
  }
  for (const entity in attrByProd) {
    if (!Object.prototype.hasOwnProperty.call(attrByProd, entity)) continue;
    addProduct(attrByProd[entity].tenant || "", attrByProd[entity].prod);
  }

  return { cells: cellList, products: products, weekly: weekly, asOf: asOf };
}

export function filterCells(bundle: InventoryBundle, q: InventoryQuery, options?: { demandOnly?: boolean }) {
  const meta = productMap(bundle.products);
  const cells: WarehouseCell[] = [];
  const prods: ProductMeta[] = [];
  const seen: Record<string, boolean> = {};

  for (let i = 0; i < bundle.cells.length; i++) {
    const cell = bundle.cells[i];
    if (!warehouseMatches(cell.warehouse, q.warehouses)) continue;
    const product = meta[productEntityKey(cell)];
    const rank = rankOf(product, cell);
    if (!matchesList(rank, q.ranks)) continue;
    if (!matchesList(cell.prod, q.products)) continue;
    const line = product ? product.productLine : "Unknown";
    const priceGroup = product ? product.priceGroup : "Unknown";
    const vendor = product ? product.vendor : "Unknown";
    const demandType = product ? product.demandType : "No Demand";
    if (!matchesList(line, q.lines)) continue;
    if (!matchesList(priceGroup, q.priceGroups || [])) continue;
    if (!matchesList(vendor, q.vendors)) continue;
    if (q.demand && demandType !== q.demand) continue;
    if (q.valueAnalysis && demandType !== q.valueAnalysis) continue;
    cells.push(cell);
    const entity = productEntityKey(cell);
    if (!seen[entity]) {
      seen[entity] = true;
      prods.push(
        product || {
          tenant: cell.tenant,
          prod: cell.prod,
          productLine: "Unknown",
          priceGroup: "Unknown",
          vendor: "Unknown",
          overallRank: cell.overallRank || cell.whseRank || "Unranked",
          avgWeekly: 0,
          peakWeekly: 0,
          weeksSold: 0,
          revenue12w: 0,
          gp12w: 0,
          units12w: 0,
          demandType: "No Demand",
        }
      );
    }
  }

  if (!q.warehouses.length && options && options.demandOnly) {
    for (let i = 0; i < bundle.products.length; i++) {
      const product = bundle.products[i];
      if (seen[productEntityKey(product)]) continue;
      if (!matchesList(product.prod, q.products)) continue;
      if (!matchesList(product.overallRank || "Unranked", q.ranks)) continue;
      if (!matchesList(product.productLine, q.lines)) continue;
      if (!matchesList(product.priceGroup || "Unknown", q.priceGroups || [])) continue;
      if (!matchesList(product.vendor, q.vendors)) continue;
      if (q.demand && product.demandType !== q.demand) continue;
      if (q.valueAnalysis && product.demandType !== q.valueAnalysis) continue;
      if (product.avgWeekly <= 0 && product.revenue12w <= 0) continue;
      seen[productEntityKey(product)] = true;
      prods.push(product);
    }
  }

  return { cells: cells, products: prods, meta: meta };
}

export function catalogsFrom(bundle: InventoryBundle) {
  const ranks: string[] = [];
  const warehouses: string[] = [];
  const lines: string[] = [];
  const priceGroups: string[] = [];
  const vendors: string[] = [];
  const products: string[] = [];
  const demandTypes: string[] = [];
  for (let i = 0; i < bundle.cells.length; i++) {
    const cell = bundle.cells[i];
    const warehouse = normalizeWarehouseKey(cell.warehouse);
    if (warehouse && warehouses.indexOf(warehouse) < 0) warehouses.push(warehouse);
    const rank = cell.overallRank || cell.whseRank || "Unranked";
    if (ranks.indexOf(rank) < 0) ranks.push(rank);
  }
  for (let i = 0; i < bundle.products.length; i++) {
    const p = bundle.products[i];
    if (p.prod && products.indexOf(p.prod) < 0) products.push(p.prod);
    if (p.productLine && lines.indexOf(p.productLine) < 0) lines.push(p.productLine);
    if (p.priceGroup && priceGroups.indexOf(p.priceGroup) < 0) priceGroups.push(p.priceGroup);
    if (p.vendor && vendors.indexOf(p.vendor) < 0) vendors.push(p.vendor);
    if (p.demandType && demandTypes.indexOf(p.demandType) < 0) demandTypes.push(p.demandType);
    if (p.overallRank && ranks.indexOf(p.overallRank) < 0) ranks.push(p.overallRank);
  }
  ranks.sort();
  warehouses.sort((a, b) => {
    const an = parseInt(a, 10);
    const bn = parseInt(b, 10);
    if (Number.isFinite(an) && Number.isFinite(bn) && String(an) === a && String(bn) === b) return an - bn;
    return a.localeCompare(b);
  });
  lines.sort();
  priceGroups.sort();
  vendors.sort();
  products.sort();
  demandTypes.sort();
  return {
    ranks: ranks,
    warehouses: warehouses,
    lines: lines,
    priceGroups: priceGroups,
    vendors: vendors,
    products: products,
    demandTypes: demandTypes.length ? demandTypes : ["Uniform Demand", "Variable Demand", "No Demand"],
  };
}

function sumCells(cells: WarehouseCell[], key: "oh" | "value" | "onPo" | "inbound" | "outbound" | "committed" | "avail") {
  let total = 0;
  for (let i = 0; i < cells.length; i++) total += cells[i][key];
  return total;
}

export function productRollup(cells: WarehouseCell[], products: ProductMeta[]) {
  const byProd: Record<string, { oh: number; value: number; onPo: number; inbound: number; avail: number; committed: number; warehouses: string[] }> = {};
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const entity = productEntityKey(cell);
    if (!byProd[entity]) {
      byProd[entity] = { oh: 0, value: 0, onPo: 0, inbound: 0, avail: 0, committed: 0, warehouses: [] };
    }
    const acc = byProd[entity];
    acc.oh += cell.oh;
    acc.value += cell.value;
    acc.onPo += cell.onPo;
    acc.inbound += cell.inbound;
    acc.avail += cell.avail;
    acc.committed += cell.committed;
    if (cell.warehouse && acc.warehouses.indexOf(cell.warehouse) < 0) acc.warehouses.push(cell.warehouse);
  }
  return products.map((p) => {
    const acc = byProd[productEntityKey(p)] || { oh: 0, value: 0, onPo: 0, inbound: 0, avail: 0, committed: 0, warehouses: [] as string[] };
    const unitCost = acc.oh > 0 ? acc.value / acc.oh : 0;
    const need = p.peakWeekly > 0 ? p.peakWeekly * COVER_WEEKS : p.avgWeekly * COVER_WEEKS;
    const incoming = acc.onPo + acc.inbound;
    const shortQty = Math.max(0, need - acc.oh - incoming);
    const weeksCover = p.avgWeekly > 0 ? acc.oh / p.avgWeekly : null;
    return {
      tenant: p.tenant,
      prod: p.prod,
      productLine: p.productLine,
      vendor: p.vendor,
      overallRank: p.overallRank || "Unranked",
      demandType: p.demandType,
      avgWeekly: p.avgWeekly,
      peakWeekly: p.peakWeekly,
      weeksSold: p.weeksSold,
      revenue12w: p.revenue12w,
      gp12w: p.gp12w,
      oh: acc.oh,
      value: acc.value,
      onPo: acc.onPo,
      inbound: acc.inbound,
      avail: acc.avail,
      committed: acc.committed,
      warehouses: acc.warehouses,
      unitCost: unitCost,
      need: need,
      shortQty: shortQty,
      shortValue: shortQty * unitCost,
      weeksCover: weeksCover,
      atRisk: shortQty > 0 || (acc.oh <= 0 && p.avgWeekly > 0) || (acc.avail <= 0 && acc.oh > 0 && p.avgWeekly > 0),
    };
  });
}

function fmtAsOf(asOf: string | null) {
  if (!asOf) return null;
  if (/GMT/i.test(asOf)) {
    const dumped = new Date(asOf);
    if (!isNaN(dumped.getTime())) return dumped.toISOString();
  }
  return asOf;
}

export function coverBucketOf(row: { weeksCover: number | null; avgWeekly: number; oh: number }) {
  if (!(row.avgWeekly > 0)) return "No demand";
  if (row.oh <= 0 || row.weeksCover == null) return "0 weeks (zero OH)";
  if (row.weeksCover < 2) return "< 2 weeks";
  if (row.weeksCover < 4) return "2–4 weeks";
  if (row.weeksCover < 8) return "4–8 weeks";
  if (row.weeksCover < 13) return "8–13 weeks";
  return "13+ weeks";
}

function coverBuckets(rows: { weeksCover: number | null; avgWeekly: number; oh: number }[]) {
  const buckets = [
    { label: "No demand", value: 0 },
    { label: "0 weeks (zero OH)", value: 0 },
    { label: "< 2 weeks", value: 0 },
    { label: "2–4 weeks", value: 0 },
    { label: "4–8 weeks", value: 0 },
    { label: "8–13 weeks", value: 0 },
    { label: "13+ weeks", value: 0 },
  ];
  for (let i = 0; i < rows.length; i++) {
    const label = coverBucketOf(rows[i]);
    for (let j = 0; j < buckets.length; j++) {
      if (buckets[j].label === label) {
        buckets[j].value += 1;
        break;
      }
    }
  }
  return buckets;
}

function rankMatrix(rows: ReturnType<typeof productRollup>, metric: "revenue" | "value" | "turns" | "gmroi") {
  const ranks: string[] = [];
  const map: Record<string, { uniform: number; variable: number; uniformVal: number; variableVal: number }> = {};
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rank = row.overallRank || "Unranked";
    if (ranks.indexOf(rank) < 0) ranks.push(rank);
    if (!map[rank]) map[rank] = { uniform: 0, variable: 0, uniformVal: 0, variableVal: 0 };
    const isVar = row.demandType === "Variable Demand";
    const amount = metric === "gmroi" ? row.gp12w : row.revenue12w;
    if (metric === "revenue") {
      if (isVar) map[rank].variable += row.revenue12w;
      else if (row.demandType === "Uniform Demand") map[rank].uniform += row.revenue12w;
    } else if (metric === "value") {
      if (isVar) map[rank].variable += row.value;
      else if (row.demandType === "Uniform Demand") map[rank].uniform += row.value;
    } else {
      if (isVar) {
        map[rank].variable += amount;
        map[rank].variableVal += row.value;
      } else if (row.demandType === "Uniform Demand") {
        map[rank].uniform += amount;
        map[rank].uniformVal += row.value;
      }
    }
  }
  ranks.sort();
  return ranks.map((rank) => {
    const m = map[rank];
    if (metric === "turns" || metric === "gmroi") {
      const uniform = metric === "gmroi" ? annualizedGmroi(m.uniform, m.uniformVal) : annualizedTurns(m.uniform, m.uniformVal);
      const variable = metric === "gmroi" ? annualizedGmroi(m.variable, m.variableVal) : annualizedTurns(m.variable, m.variableVal);
      return {
        rank: rank,
        uniform: uniform.value,
        variable: variable.value,
        uniformInfinite: uniform.infinite,
        variableInfinite: variable.infinite,
      };
    }
    return {
      rank: rank,
      uniform: m.uniform,
      variable: m.variable,
      uniformInfinite: false,
      variableInfinite: false,
    };
  });
}

function topProducts(rows: ReturnType<typeof productRollup>, key: "oh" | "value", n: number, combined: boolean) {
  const sorted = rows.slice().sort((a, b) => b[key] - a[key]);
  const out: { prod: string; value: number; tenant?: string }[] = [];
  for (let i = 0; i < sorted.length && i < n && sorted[i][key] > 0; i++) {
    out.push(withTenantField({ prod: sorted[i].prod, value: sorted[i][key] }, sorted[i].tenant, combined));
  }
  return out;
}

function donutFrom(cells: WarehouseCell[], key: "oh" | "value") {
  return groupWarehouseDonut(cells, key);
}

function lineDonut(rows: ReturnType<typeof productRollup>) {
  const map: Record<string, number> = {};
  const labels: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = rows[i].productLine || "Unknown";
    if (!map[label]) {
      map[label] = 0;
      labels.push(label);
    }
    map[label] += rows[i].value;
  }
  const slices: { label: string; value: number }[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (map[labels[i]] > 0) slices.push({ label: labels[i], value: map[labels[i]] });
  }
  return groupTopN(slices, DONUT_SLICE_MAX);
}

function weeklySeries(
  bundle: InventoryBundle,
  prodSet: Record<string, boolean>,
  filtered: boolean,
  now?: Date
) {
  const rows: { week: string; units: number; sales: number }[] = [];
  for (let i = 0; i < bundle.weekly.length; i++) {
    const row = bundle.weekly[i];
    if (filtered && !prodSet[productEntityKey(row)]) continue;
    const week = isoDay(row.week);
    if (!week) continue;
    rows.push({ week: week, units: row.units, sales: row.sales });
  }
  return fillAndSortDemandSeries(rows, now);
}

export function buildOverview(bundle: InventoryBundle, q: InventoryQuery, options?: { now?: Date }) {
  const combined = isCombinedScope(q);
  const filtered = filterCells(bundle, q);
  const rolled = productRollup(filtered.cells, filtered.products);
  const prodSet: Record<string, boolean> = {};
  for (let i = 0; i < rolled.length; i++) prodSet[productEntityKey(rolled[i])] = true;
  const totalValue = sumCells(filtered.cells, "value");
  const productCount = rolled.length;
  let sales12w = 0;
  let gp12w = 0;
  for (let i = 0; i < rolled.length; i++) {
    sales12w += rolled[i].revenue12w;
    gp12w += rolled[i].gp12w;
  }
  const overviewRatios = skuInventoryRatios({ sales12w: sales12w, gp12w: gp12w, inventoryValue: totalValue });
  return {
    asOf: fmtAsOf(bundle.asOf),
    ruleNote:
      "Inventory is a current snapshot. Uniform vs Variable comes from the last 12 weeks of shipments: Variable when peak is at least 3× average or sales landed in 3 or fewer weeks.",
    kpis: {
      totalValue: totalValue,
      productCount: productCount,
      totalOnHand: sumCells(filtered.cells, "oh"),
      gmroi: overviewRatios.gmroi,
      gmroiInfinite: overviewRatios.gmroiInfinite,
      turns: overviewRatios.turns,
      turnsInfinite: overviewRatios.turnsInfinite,
    },
    demandSeries: weeklySeries(bundle, prodSet, true, options && options.now),
    cover: coverBuckets(rolled),
    revenueByRank: rankMatrix(rolled, "revenue"),
    valueByRank: rankMatrix(rolled, "value"),
    turnoverByRank: rankMatrix(rolled, "turns"),
    gmroiByRank: rankMatrix(rolled, "gmroi"),
    onHandByWarehouse: donutFrom(filtered.cells, "oh"),
    valueByWarehouse: donutFrom(filtered.cells, "value"),
    topOh: topProducts(rolled, "oh", 10, combined),
    topValue: topProducts(rolled, "value", 10, combined),
    catalogs: catalogsFrom(bundle),
  };
}

export function buildValue(bundle: InventoryBundle, q: InventoryQuery) {
  const filtered = filterCells(bundle, q);
  const rolled = productRollup(filtered.cells, filtered.products);
  let avgWeekly = 0;
  let peakWeekly = 0;
  const n = rolled.length;
  // Unweighted mean at product grain after warehouse qty is summed. Averaging duplicated warehouse rows would understate slow movers that sit in one warehouse and over-weight SKUs split across branches.
  for (let i = 0; i < n; i++) {
    avgWeekly += rolled[i].avgWeekly;
    peakWeekly += rolled[i].peakWeekly;
  }
  return {
    asOf: fmtAsOf(bundle.asOf),
    kpis: {
      totalValue: sumCells(filtered.cells, "value"),
      totalOnHand: sumCells(filtered.cells, "oh"),
      avgWeeklyDemand: n ? avgWeekly / n : 0,
      peakWeeklyDemand: n ? peakWeekly / n : 0,
      productCount: n,
    },
    valueByLine: lineDonut(rolled),
    valueByWarehouse: donutFrom(filtered.cells, "value"),
    catalogs: catalogsFrom(bundle),
  };
}

function gmroiView(row: ReturnType<typeof productRollup>[number], combined: boolean) {
  const ratios = skuInventoryRatios({ sales12w: row.revenue12w, gp12w: row.gp12w, inventoryValue: row.value });
  return withTenantField({
    prod: row.prod,
    warehouses: row.warehouses.join(", ") || "none",
    rank: row.overallRank,
    vendor: row.vendor,
    productLine: row.productLine,
    demandType: row.demandType,
    oh: row.oh,
    value: row.value,
    revenue12w: row.revenue12w,
    gp12w: row.gp12w,
    cogs12w: ratios.cogs12w,
    gmPct: ratios.gmPct,
    turns: ratios.turns,
    turnsInfinite: ratios.turnsInfinite,
    gmroi: ratios.gmroi,
    gmroiInfinite: ratios.gmroiInfinite,
    periodGmroi: ratios.periodGmroi,
    periodGmroiInfinite: ratios.periodGmroiInfinite,
    cogsTurns: ratios.cogsTurns,
    cogsTurnsInfinite: ratios.cogsTurnsInfinite,
    dio: ratios.dio,
    weeksCover: row.weeksCover,
  }, row.tenant, combined);
}

function groupGmroi(
  rows: ReturnType<typeof productRollup>,
  key: "productLine" | "vendor" | "overallRank",
  combined: boolean
) {
  const map: Record<string, { label: string; tenant?: string; sales12w: number; gp12w: number; value: number; skus: number }> = {};
  const labels: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const label = rows[i][key] || "Unknown";
    const id = key === "vendor" && combined ? masterKey(rows[i].tenant || "", label) : label;
    if (!map[id]) {
      map[id] = { label: label, tenant: rows[i].tenant, sales12w: 0, gp12w: 0, value: 0, skus: 0 };
      labels.push(id);
    }
    map[id].sales12w += rows[i].revenue12w;
    map[id].gp12w += rows[i].gp12w;
    map[id].value += rows[i].value;
    map[id].skus += 1;
  }
  const out = labels.map((id) => {
    const acc = map[id];
    const ratios = skuInventoryRatios({
      sales12w: acc.sales12w,
      gp12w: acc.gp12w,
      inventoryValue: acc.value,
    });
    return withTenantField({
      label: acc.label,
      skus: acc.skus,
      value: acc.value,
      sales12w: acc.sales12w,
      gp12w: acc.gp12w,
      gmPct: ratios.gmPct,
      turns: ratios.turns,
      turnsInfinite: ratios.turnsInfinite,
      gmroi: ratios.gmroi,
      gmroiInfinite: ratios.gmroiInfinite,
      chartGmroi: ratios.gmroiInfinite ? 0 : ratios.gmroi || 0,
    }, acc.tenant, combined && key === "vendor");
  });
  out.sort((a, b) => compareNullableNumber(a.gmroi, b.gmroi, "desc"));
  return out;
}

function sortGmroiRows(rows: ReturnType<typeof gmroiView>[], dir: "desc" | "asc") {
  return rows.slice().sort((a, b) => {
    const cmp = compareNullableNumber(a.gmroi, b.gmroi, dir);
    if (cmp) return cmp;
    return b.value - a.value || String(a.prod).localeCompare(String(b.prod));
  });
}

export function buildGmroi(bundle: InventoryBundle, q: InventoryQuery, options?: { limit?: number }) {
  const combined = isCombinedScope(q);
  const filtered = filterCells(bundle, q);
  const rolled = productRollup(filtered.cells, filtered.products);
  const views = rolled.map((row) => gmroiView(row, combined));
  let sales12w = 0;
  let gp12w = 0;
  for (let i = 0; i < views.length; i++) {
    sales12w += views[i].revenue12w;
    gp12w += views[i].gp12w;
  }
  const inventoryValue = sumCells(filtered.cells, "value");
  const ratios = skuInventoryRatios({ sales12w: sales12w, gp12w: gp12w, inventoryValue: inventoryValue });
  const withStock = views.filter((row) => row.value > 0);
  const limit = options && options.limit ? options.limit : 50;
  return {
    asOf: fmtAsOf(bundle.asOf),
    rule: GMROI_RULE,
    demandWeeks: DEMAND_WEEKS,
    kpis: {
      gmroi: ratios.gmroi,
      gmroiInfinite: ratios.gmroiInfinite,
      turns: ratios.turns,
      turnsInfinite: ratios.turnsInfinite,
      gmPct: ratios.gmPct,
      dio: ratios.dio,
      periodGmroi: ratios.periodGmroi,
      periodGmroiInfinite: ratios.periodGmroiInfinite,
      cogsTurns: ratios.cogsTurns,
      cogsTurnsInfinite: ratios.cogsTurnsInfinite,
      inventoryValue: inventoryValue,
      sales12w: sales12w,
      gp12w: gp12w,
      cogs12w: ratios.cogs12w,
      skuCount: views.length,
    },
    gmroiByRank: rankMatrix(rolled, "gmroi"),
    turnsByRank: rankMatrix(rolled, "turns"),
    byLine: groupGmroi(rolled, "productLine", combined).slice(0, 12),
    byVendor: groupGmroi(rolled, "vendor", combined).slice(0, 12),
    topGmroi: sortGmroiRows(withStock, "desc").slice(0, limit),
    lowGmroi: sortGmroiRows(withStock, "asc").slice(0, limit),
    catalogs: catalogsFrom(bundle),
  };
}

export function gmroiExportRows(bundle: InventoryBundle, q: InventoryQuery) {
  const combined = isCombinedScope(q);
  const filtered = filterCells(bundle, q);
  const rolled = productRollup(filtered.cells, filtered.products);
  return sortGmroiRows(rolled.map((row) => gmroiView(row, combined)), "desc").map((row) => ({
    ...row,
    turns: row.turns,
    gmroi: row.gmroi,
    periodGmroi: row.periodGmroi,
    cogsTurns: row.cogsTurns,
  }));
}

export function buildLacking(bundle: InventoryBundle, q: InventoryQuery, options?: { limit?: number }) {
  const combined = isCombinedScope(q);
  const filtered = filterCells(bundle, q, { demandOnly: true });
  const rolled = productRollup(filtered.cells, filtered.products);
  const atRisk = rolled.filter((row) => row.atRisk).sort((a, b) => b.shortValue - a.shortValue || b.shortQty - a.shortQty);
  const zeroOh = rolled
    .filter((row) => row.oh <= 0 && row.avgWeekly > 0)
    .sort((a, b) => b.avgWeekly - a.avgWeekly);
  const belowCover = rolled
    .filter((row) => row.avgWeekly > 0 && (row.weeksCover == null || row.weeksCover < COVER_WEEKS))
    .sort((a, b) => (rowWeeks(a) - rowWeeks(b)) || b.shortValue - a.shortValue);

  let shortQty = 0;
  let shortValue = 0;
  let aCover = 0;
  let aCoverN = 0;
  for (let i = 0; i < atRisk.length; i++) {
    shortQty += atRisk[i].shortQty;
    shortValue += atRisk[i].shortValue;
    if (atRisk[i].overallRank === "A" && atRisk[i].weeksCover != null) {
      aCover += atRisk[i].weeksCover || 0;
      aCoverN += 1;
    }
  }

  const vendorMap: Record<string, { label: string; tenant?: string; value: number }> = {};
  const vendorLabels: string[] = [];
  for (let i = 0; i < atRisk.length; i++) {
    const vendor = atRisk[i].vendor || "Unknown";
    const id = combined ? masterKey(atRisk[i].tenant || "", vendor) : vendor;
    if (!vendorMap[id]) {
      vendorMap[id] = { label: vendor, tenant: atRisk[i].tenant, value: 0 };
      vendorLabels.push(id);
    }
    vendorMap[id].value += atRisk[i].shortValue;
  }
  const vendorSlices: { label: string; value: number; tenant?: string }[] = [];
  for (let i = 0; i < vendorLabels.length; i++) {
    const acc = vendorMap[vendorLabels[i]];
    if (acc.value > 0) vendorSlices.push(withTenantField({ label: acc.label, value: acc.value }, acc.tenant, combined));
  }

  const incoming = rolled
    .filter((row) => row.atRisk && (row.onPo > 0 || row.inbound > 0 || row.shortQty > 0))
    .slice()
    .sort((a, b) => b.shortQty - a.shortQty)
    .slice(0, 15)
    .map((row) =>
      withTenantField(
        {
          prod: row.prod,
          shortQty: row.shortQty,
          incoming: row.onPo + row.inbound,
          oh: row.oh,
        },
        row.tenant,
        combined
      )
    );

  const limit = options && options.limit ? options.limit : 250;
  const table = atRisk.slice(0, limit).map((row) =>
    withTenantField(
      {
        prod: row.prod,
        warehouses: row.warehouses.join(", ") || "none",
        rank: row.overallRank,
        vendor: row.vendor,
        productLine: row.productLine,
        demandType: row.demandType,
        weeksSold: row.weeksSold,
        demandRule: DEMAND_RULE,
        oh: row.oh,
        onPo: row.onPo,
        inbound: row.inbound,
        avail: row.avail,
        avgWeekly: row.avgWeekly,
        peakWeekly: row.peakWeekly,
        need: row.need,
        shortQty: row.shortQty,
        shortValue: row.shortValue,
        weeksCover: row.weeksCover,
      },
      row.tenant,
      combined
    )
  );

  return {
    asOf: fmtAsOf(bundle.asOf),
    rule: LACKING_RULE,
    coverWeeks: COVER_WEEKS,
    demandWeeks: DEMAND_WEEKS,
    kpis: {
      atRiskSkus: atRisk.length,
      shortValue: shortValue,
      shortQty: shortQty,
      aItemWeeksCover: aCoverN ? aCover / aCoverN : null,
      zeroOhWithDemand: zeroOh.length,
    },
    worst: table,
    totalAtRisk: atRisk.length,
    zeroOh: zeroOh.slice(0, 15).map((row) =>
      withTenantField(
        {
          prod: row.prod,
          vendor: row.vendor,
          rank: row.overallRank,
          avgWeekly: row.avgWeekly,
          peakWeekly: row.peakWeekly,
          onPo: row.onPo,
          inbound: row.inbound,
          shortQty: row.shortQty,
          shortValue: row.shortValue,
        },
        row.tenant,
        combined
      )
    ),
    belowCover: belowCover.slice(0, 15).map((row) =>
      withTenantField(
        {
          prod: row.prod,
          rank: row.overallRank,
          oh: row.oh,
          weeksCover: row.weeksCover,
          avgWeekly: row.avgWeekly,
          shortQty: row.shortQty,
        },
        row.tenant,
        combined
      )
    ),
    incoming: incoming,
    vendorShort: groupTopN(vendorSlices, DONUT_SLICE_MAX),
    catalogs: catalogsFrom(bundle),
  };
}

function rowWeeks(row: { weeksCover: number | null }) {
  return row.weeksCover == null ? -1 : row.weeksCover;
}

export function lackingExportRows(bundle: InventoryBundle, q: InventoryQuery) {
  const built = buildLacking(bundle, q, { limit: 10000 });
  return built.worst;
}

