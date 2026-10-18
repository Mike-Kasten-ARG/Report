// @ts-nocheck
import { getSql } from "./db";
import {
  AGED_OPEN_DAYS,
  EXCEPTION_ROW_MAX,
  EXPORT_ROW_MAX,
  RECENT_DEMAND_DAYS,
  labels,
  num,
  opsInvoiceScanStart,
  text,
  type OpsQuery,
} from "./opsQuery";
import {
  OPS_WAREHOUSE_RULE,
  exceptionRows,
  fillFromStockRate,
} from "./opsWarehouseCore";
import type { TenantScope } from "./tenant-scope";
import { isCombinedScope, masterKey, tenantTagOf, tenantTagsFrom, withTenantField } from "./tenantScopeQuery";

/**
 * Exception SKUs + aging + catalogs. One MATERIALIZED 90-day BO demand scan
 * (header-driven), hash-joined to inventory on TRIM(prod_num) — skip joining
 * on the warehouse CASE expression as the primary key. Aging joins stock
 * after LIMIT 80 so live SO date parse does not nested-loop the status dump.
 */
export async function loadWarehouseSlices(q: OpsQuery, options?: { limit?: number }) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const soStartDate = q.soStartDate;
  const soEndDate = q.soEndDate;
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const limit = options && options.limit ? options.limit : EXCEPTION_ROW_MAX;

  const [demandRows, agedRows, writerRows, monthRows] = await Promise.all([
    sql`
      WITH demand AS MATERIALIZED (
        SELECT
          TRIM(d.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
          CASE
            WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
            WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
            ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
          END as warehouse,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_ord,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_shp,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo
        FROM public.nte_invoice_h h
        INNER JOIN public.nte_invoice_d d
          ON d."INVOICE#" = h.invoice_num
          AND TRIM(d.tenant_id::text) = TRIM(h.tenant_id::text)
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
          AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        WHERE 1=1
          AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
          AND h.inv_date IS NOT NULL
          AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${RECENT_DEMAND_DAYS}))::date
          AND h.inv_date::date < (CURRENT_DATE + INTERVAL '1 day')
          AND COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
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
        GROUP BY 1, 2, 3
        HAVING COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) > 0
      )
      SELECT
        demand.tenant_tag,
        demand.prod,
        demand.warehouse,
        demand.qty_ord,
        demand.qty_shp,
        demand.qty_bo,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.oh), ',', ''), ' ', ''), '')::numeric, 0) as oh,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.comm_av), ',', ''), ' ', ''), '')::numeric, 0) as committed,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.on_po), ',', ''), ' ', ''), '')::numeric, 0) as on_po,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.avail), ',', ''), ' ', ''), '')::numeric, 0) as avail,
        COALESCE(NULLIF(TRIM(s.overall_rank), ''), NULLIF(TRIM(s.whse_rank), ''), 'Unranked') as rank
      FROM demand
      LEFT JOIN public.nte_inventory_status s
        ON TRIM(s.tenant_id::text) = demand.tenant_tag
        AND COALESCE(NULLIF(TRIM(s.prod_num), ''), 'Unknown') = demand.prod
        AND CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END = demand.warehouse
    `,
    sql`
      WITH aged AS MATERIALIZED (
        SELECT
          TRIM(d.tenant_id::text) as tenant_tag,
          COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
          CASE
            WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
            WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
            ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
          END as warehouse,
          NULLIF(TRIM(h.order_num), '') as order_num,
          GREATEST(0, CURRENT_DATE - h.ord_date) as order_age,
          COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo
        FROM public.nte_so_d d
        INNER JOIN (
          SELECT
            TRIM(h.tenant_id::text) as tenant_tag,
            h.order_num,
            h.whse,
            CASE
              WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
              WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
              ELSE NULL
            END as ord_date
          FROM public.nte_so_h h
          WHERE 1=1
            AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
        ) h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '') AND h.tenant_tag = TRIM(d.tenant_id::text)
        WHERE COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) > 0
          AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
          AND (${soStartDate}::date IS NULL OR h.ord_date BETWEEN ${soStartDate}::date AND ${soEndDate}::date)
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
        GROUP BY 1, 2, 3, 4, 5
        HAVING GREATEST(0, CURRENT_DATE - MAX(h.ord_date)) >= ${AGED_OPEN_DAYS}
        ORDER BY 4 DESC
        LIMIT 80
      )
      SELECT
        aged.tenant_tag,
        aged.prod,
        aged.warehouse,
        aged.order_num,
        aged.order_age,
        aged.qty_bo,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.oh), ',', ''), ' ', ''), '')::numeric, 0) as oh,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.avail), ',', ''), ' ', ''), '')::numeric, 0) as avail,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(s.on_po), ',', ''), ' ', ''), '')::numeric, 0) as on_po
      FROM aged
      LEFT JOIN public.nte_inventory_status s
        ON TRIM(s.tenant_id::text) = aged.tenant_tag
        AND COALESCE(NULLIF(TRIM(s.prod_num), ''), 'Unknown') = aged.prod
        AND CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END = aged.warehouse
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date >= ${startDate}::date)
        AND (${endDate}::date IS NULL OR h.inv_date::date < (${endDate}::date + INTERVAL '1 day'))
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      ORDER BY label
      LIMIT 200
    `,
    sql`
      SELECT DISTINCT TO_CHAR(h.inv_date::date, 'YYYY-MM') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date >= ${startDate}::date)
        AND (${endDate}::date IS NULL OR h.inv_date::date < (${endDate}::date + INTERVAL '1 day'))
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      ORDER BY label
      LIMIT 48
    `,
  ]);

  const combined = isCombinedScope(q);
  const stock: Record<string, { oh: number; committed: number; onPo: number; avail: number; rank: string }> = {};
  const demand: { tenant?: string; prod: string; warehouse: string; ordered: number; shipped: number; bo: number }[] = [];
  for (let i = 0; i < demandRows.length; i++) {
    const tenant = tenantTagOf(demandRows[i]);
    const prod = text(demandRows[i].prod, "Unknown");
    const whse = text(demandRows[i].warehouse, "Unknown");
    demand.push({
      tenant: tenant || undefined,
      prod: prod,
      warehouse: whse,
      ordered: num(demandRows[i].qty_ord),
      shipped: num(demandRows[i].qty_shp),
      bo: num(demandRows[i].qty_bo),
    });
    stock[masterKey(tenant, prod) + "\t" + whse] = {
      oh: num(demandRows[i].oh),
      committed: num(demandRows[i].committed),
      onPo: num(demandRows[i].on_po),
      avail: num(demandRows[i].avail),
      rank: text(demandRows[i].rank, "Unranked"),
    };
  }

  const allExceptions = exceptionRows(demand, stock, combined);
  const exceptions = allExceptions.slice(0, limit);

  const aging: {
    orderNum: string;
    prod: string;
    warehouse: string;
    orderAge: number;
    bo: number;
    oh: number;
    avail: number;
    onPo: number;
  }[] = [];
  for (let i = 0; i < agedRows.length; i++) {
    const oh = num(agedRows[i].oh);
    const avail = num(agedRows[i].avail);
    if (avail > 0 && oh > 0) continue;
    aging.push(withTenantField({
      orderNum: text(agedRows[i].order_num, "Unknown"),
      prod: text(agedRows[i].prod, "Unknown"),
      warehouse: text(agedRows[i].warehouse, "Unknown"),
      orderAge: num(agedRows[i].order_age),
      bo: num(agedRows[i].qty_bo),
      oh: oh,
      avail: avail,
      onPo: num(agedRows[i].on_po),
    }, tenantTagOf(agedRows[i]), combined));
  }

  return {
    partial: "slices",
    catalogs: {
      warehouses: [],
      writers: labels(writerRows, "label"),
      yearMonths: labels(monthRows, "label"),
    },
    ruleNote: OPS_WAREHOUSE_RULE,
    kpis: {
      exceptionSkus: allExceptions.length,
      fillFromStock: fillFromStockRate(demand, stock),
      agedShort: aging.length,
    },
    exceptions: exceptions,
    totalExceptions: allExceptions.length,
    aging: aging.slice(0, 20),
    coverDays: RECENT_DEMAND_DAYS,
  };
}

export async function warehouseExportRows(q: OpsQuery) {
  const built = await loadWarehouseSlices(q, { limit: EXPORT_ROW_MAX });
  return built.exceptions;
}
