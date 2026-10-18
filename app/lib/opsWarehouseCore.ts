// @ts-nocheck
import { getSql } from "./db";
import {
  RECENT_DEMAND_DAYS,
  clampRate,
  num,
  text,
  type OpsQuery,
} from "./opsQuery";
import type { TenantScope } from "./tenant-scope";
import { masterKey, tenantTagsFrom, withTenantField } from "./tenantScopeQuery";

/** Nested REPLACE is far cheaper than REGEXP_REPLACE on every invoice / status row. */
export const OPS_WAREHOUSE_QTY_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export const OPS_WAREHOUSE_RULE =
  "Readiness compares recent backorders to current warehouse stock. Exception SKUs were recently backordered and now have no on-hand, no available, or not enough stock. Aged rows are open order lines still short after 14+ days.";

export const OPS_WAREHOUSE_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesCountDistinct: false,
  usesCreateIndex: false,
  driveFromInvoiceHeader: true,
  invDatePredicate: "h.inv_date::date",
  qty: OPS_WAREHOUSE_QTY_SQL,
  /** First paint: warehouse-grain stock + 90-day invoice heat. No SKU join, no SO parse. */
  warehouseGrainOnly: true,
  skipSkuInventoryJoin: true,
  noSalesOrders: true,
  noCatalogs: true,
  deferExceptionsAndAging: true,
};

export type WarehouseException = {
  tenant?: string;
  prod: string;
  warehouse: string;
  rank: string;
  oh: number;
  committed: number;
  onPo: number;
  avail: number;
  ordered: number;
  shipped: number;
  bo: number;
  shortQty: number;
  reason: string;
};

export function sortWhse(a: string, b: string) {
  const an = parseInt(a, 10);
  const bn = parseInt(b, 10);
  if (Number.isFinite(an) && Number.isFinite(bn) && String(an) === a && String(bn) === b) return an - bn;
  return a.localeCompare(b);
}

function stockKey(row: { tenant?: string; prod: string; warehouse: string }) {
  if (!row.tenant) return row.prod + "\t" + row.warehouse;
  return masterKey(row.tenant, row.prod) + "\t" + row.warehouse;
}

export function exceptionRows(
  demand: { tenant?: string; prod: string; warehouse: string; ordered: number; shipped: number; bo: number }[],
  stock: Record<string, { oh: number; committed: number; onPo: number; avail: number; rank: string }>,
  combined?: boolean
) {
  const rows: WarehouseException[] = [];
  for (let i = 0; i < demand.length; i++) {
    const d = demand[i];
    const key = stockKey(d);
    const s = stock[key] || { oh: 0, committed: 0, onPo: 0, avail: 0, rank: "" };
    const shortQty = Math.max(0, d.bo - Math.max(0, s.avail));
    const zeroOh = s.oh <= 0 && (d.bo > 0 || d.ordered > 0);
    const unavail = s.avail <= 0 && (d.bo > 0 || d.ordered > 0);
    if (!zeroOh && !unavail && !(shortQty > 0)) continue;
    const reasons: string[] = [];
    if (zeroOh) reasons.push("OH=0");
    if (unavail) reasons.push("Avail≤0");
    if (shortQty > 0) reasons.push("Short vs BO");
    rows.push(withTenantField({
      prod: d.prod,
      warehouse: d.warehouse,
      rank: s.rank || "Unranked",
      oh: s.oh,
      committed: s.committed,
      onPo: s.onPo,
      avail: s.avail,
      ordered: d.ordered,
      shipped: d.shipped,
      bo: d.bo,
      shortQty: shortQty,
      reason: reasons.join(", "),
    }, d.tenant, !!combined));
  }
  rows.sort((a, b) => b.shortQty - a.shortQty || b.bo - a.bo || b.ordered - a.ordered);
  return rows;
}

export function fillFromStockRate(
  demand: { tenant?: string; prod: string; warehouse: string; bo: number }[],
  stock: Record<string, { avail: number }>
) {
  let readyOh = 0;
  let readyNeed = 0;
  for (let i = 0; i < demand.length; i++) {
    const d = demand[i];
    const st = stock[stockKey(d)];
    const need = Math.max(d.bo, 0);
    readyNeed += need;
    readyOh += Math.min(need, st ? Math.max(0, st.avail) : 0);
  }
  return clampRate(readyOh, readyNeed);
}

export function emptyWarehouseCatalogs() {
  return { warehouses: [] as string[], writers: [] as string[], yearMonths: [] as string[] };
}

export function warehouseChrome(extra?: Record<string, unknown>) {
  return Object.assign(
    {
      partial: "core",
      catalogs: emptyWarehouseCatalogs(),
      ruleNote: OPS_WAREHOUSE_RULE,
      kpis: {
        exceptionSkus: null as number | null,
        fillFromStock: null as number | null,
        totalOh: 0,
        totalCommitted: 0,
        totalOnPo: 0,
        totalAvail: 0,
        agedShort: null as number | null,
      },
      heat: [] as {
        warehouse: string;
        fill: number;
        boQty: number;
        oh: number;
        committed: number;
        onPo: number;
        avail: number;
      }[],
      exceptions: [] as WarehouseException[],
      totalExceptions: 0,
      aging: [] as {
        orderNum: string;
        prod: string;
        warehouse: string;
        orderAge: number;
        bo: number;
        oh: number;
        avail: number;
        onPo: number;
      }[],
      coverDays: RECENT_DEMAND_DAYS,
    },
    extra || {}
  );
}

/**
 * First-paint Warehouse Readiness: company warehouse-grain stock KPIs + 90-day
 * invoice heat. Drive invoices from date-filtered headers. Skip SKU-level
 * nte_inventory_status joins, live SO date parse, and catalogs.
 */
export async function loadWarehouseCore(q: OpsQuery) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;

  const [statusAgg, heatInv] = await Promise.all([
    sql`
      SELECT
        CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END as warehouse,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.oh), ',', ''), ' ', ''), '')::numeric, 0)), 0) as oh,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.comm_av), ',', ''), ' ', ''), '')::numeric, 0)), 0) as committed,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.on_po), ',', ''), ' ', ''), '')::numeric, 0)), 0) as on_po,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.avail), ',', ''), ' ', ''), '')::numeric, 0)), 0) as avail
      FROM public.nte_inventory_status s
      WHERE 1=1
        AND TRIM(s.tenant_id::text) = ANY(${tags}::text[])
        AND (
          ${warehouse}::text IS NULL
          OR LOWER(
            CASE
              WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
              WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
              ELSE TRIM(s.whse_num)
            END
          ) = LOWER(${warehouse})
        )
      GROUP BY 1
    `,
    sql`
      SELECT
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_shp,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_ord,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${RECENT_DEMAND_DAYS}))::date
        AND h.inv_date::date < (CURRENT_DATE + INTERVAL '1 day')
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) = LOWER(${writer}))
        AND (
          ${warehouse}::text IS NULL
          OR LOWER(
            CASE
              WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
              WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
              ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
            END
          ) = LOWER(${warehouse})
        )
      GROUP BY 1
    `,
  ]);

  const heatStock: Record<string, { oh: number; committed: number; onPo: number; avail: number }> = {};
  const warehouses: string[] = [];
  let totalOh = 0;
  let totalComm = 0;
  let totalPo = 0;
  let totalAvail = 0;

  for (let i = 0; i < statusAgg.length; i++) {
    const whse = text(statusAgg[i].warehouse, "Unknown");
    const oh = num(statusAgg[i].oh);
    const committed = num(statusAgg[i].committed);
    const onPo = num(statusAgg[i].on_po);
    const avail = num(statusAgg[i].avail);
    heatStock[whse] = { oh: oh, committed: committed, onPo: onPo, avail: avail };
    if (whse && warehouses.indexOf(whse) < 0) warehouses.push(whse);
    totalOh += oh;
    totalComm += committed;
    totalPo += onPo;
    totalAvail += avail;
  }

  const heat: {
    warehouse: string;
    fill: number;
    boQty: number;
    oh: number;
    committed: number;
    onPo: number;
    avail: number;
  }[] = [];
  for (let i = 0; i < heatInv.length; i++) {
    const whse = text(heatInv[i].warehouse, "Unknown");
    const st = heatStock[whse] || { oh: 0, committed: 0, onPo: 0, avail: 0 };
    const fill = clampRate(num(heatInv[i].qty_shp), num(heatInv[i].qty_ord));
    heat.push({
      warehouse: whse,
      fill: fill == null ? 0 : fill * 100,
      boQty: num(heatInv[i].qty_bo),
      oh: st.oh,
      committed: st.committed,
      onPo: st.onPo,
      avail: st.avail,
    });
    if (whse && warehouses.indexOf(whse) < 0) warehouses.push(whse);
  }
  heat.sort((a, b) => sortWhse(a.warehouse, b.warehouse));
  warehouses.sort(sortWhse);

  return warehouseChrome({
    catalogs: { warehouses: warehouses, writers: [], yearMonths: [] },
    kpis: {
      exceptionSkus: null,
      fillFromStock: null,
      totalOh: totalOh,
      totalCommitted: totalComm,
      totalOnPo: totalPo,
      totalAvail: totalAvail,
      agedShort: null,
    },
    heat: heat,
  });
}
