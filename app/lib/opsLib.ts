// @ts-nocheck
import { getSql } from "./db";
import { loadOverviewCore } from "./opsOverviewCore";
import { mergeOpsOverview } from "./opsOverviewMode";
import { loadOverviewSlices } from "./opsOverviewSlices";
import {
  CYCLE_TYPICAL_MAX,
  OPEN_ROW_MAX,
  TOP_N,
  clampRate,
  groupTopN,
  isoDay,
  labels,
  num,
  opsInvoiceScanStart,
  text,
  type OpsQuery,
} from "./opsQuery";
import type { TenantScope } from "./tenant-scope";
import { isCombinedScope, masterKey, tenantTagOf, tenantTagsFrom, withTenantField } from "./tenantScopeQuery";

export type OpsCatalogs = {
  warehouses: string[];
  writers: string[];
  yearMonths: string[];
};

function sortWhse(a: string, b: string) {
  const an = parseInt(a, 10);
  const bn = parseInt(b, 10);
  if (Number.isFinite(an) && Number.isFinite(bn) && String(an) === a && String(bn) === b) return an - bn;
  return a.localeCompare(b);
}

function mergeLabels(a: string[], b: string[]) {
  const out = a.slice();
  for (let i = 0; i < b.length; i++) {
    if (b[i] && out.indexOf(b[i]) < 0) out.push(b[i]);
  }
  return out;
}

export async function loadOpsCatalogs(q: OpsQuery): Promise<OpsCatalogs> {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;

  const [whseRows, writerRows, monthRows] = await Promise.all([
    sql`
      SELECT DISTINCT
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
        AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
      ORDER BY label
      LIMIT 200
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      ORDER BY label
      LIMIT 200
    `,
    sql`
      SELECT DISTINCT TO_CHAR(h.inv_date::date, 'YYYY-MM') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      ORDER BY label
      LIMIT 48
    `,
  ]);

  const warehouses = labels(whseRows, "label").sort(sortWhse);
  return {
    warehouses: warehouses,
    writers: labels(writerRows, "label"),
    yearMonths: labels(monthRows, "label"),
  };
}

/** Filter dropdowns without scanning invoice_d. Fill & Rates overview still uses loadOpsCatalogs. */
export async function loadOpsCatalogsLite(q: OpsQuery): Promise<OpsCatalogs> {
  if (q.productLine || q.priceGroup) {
    return loadOpsCatalogs(Object.assign({}, q, { startDate: opsInvoiceScanStart(q) }));
  }
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;

  const [whseRows, writerRows, monthRows] = await Promise.all([
    sql`
      SELECT DISTINCT
        CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END as label
      FROM public.nte_inventory_status s
      WHERE TRIM(s.tenant_id::text) = ANY(${tags}::text[])
      ORDER BY label
      LIMIT 200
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

  const warehouses = labels(whseRows, "label").sort(sortWhse);
  return {
    warehouses: warehouses,
    writers: labels(writerRows, "label"),
    yearMonths: labels(monthRows, "label"),
  };
}

/** Full Fill & Rates payload (Ask Mike / non-progressive clients). Page uses core then slices. */
export async function loadOverview(q: OpsQuery) {
  const [core, slices] = await Promise.all([loadOverviewCore(q), loadOverviewSlices(q)]);
  return mergeOpsOverview(core, slices);
}

export async function loadBackorders(q: OpsQuery) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const soStartDate = q.soStartDate;
  const soEndDate = q.soEndDate;

  const [whseRows, prodRows, monthRows, openRows, soWriterRows, catalogs] = await Promise.all([
    sql`
      SELECT
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      HAVING COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) > 0
      ORDER BY qty_bo DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TRIM(d.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      GROUP BY 1, 2
      HAVING COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) > 0
      ORDER BY qty_bo DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_ord
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      ORDER BY 1
    `,
    sql`
      SELECT
        TRIM(d.tenant_id::text) as tenant_tag,
        NULLIF(TRIM(d."ORDER#"), '') as order_num,
        COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer,
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        h.ord_date,
        GREATEST(0, CURRENT_DATE - h.ord_date) as order_age,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) as qty_bo,
        (
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)
          * COALESCE(
              NULLIF(REPLACE(REPLACE(TRIM(d."NET.PRICE"), ',', ''), ' ', ''), '')::numeric,
              NULLIF(REPLACE(REPLACE(TRIM(d."PRICE"), ',', ''), ' ', ''), '')::numeric,
              0
            )
        ) as open_amt,
        COUNT(*) OVER() as total_rows
      FROM public.nte_so_d d
      INNER JOIN (
        SELECT
          TRIM(h.tenant_id::text) as tenant_tag,
          h.order_num,
          h.cname,
          h.name,
          h.cust_num,
          h.writer,
          h.branch,
          h.whse,
          h.slsman,
          CASE
            WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
            WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}'), 'MM-DD-YY')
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
      ORDER BY GREATEST(0, CURRENT_DATE - h.ord_date) DESC NULLS LAST,
        COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) DESC,
        NULLIF(TRIM(d."ORDER#"), ''),
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')
      LIMIT ${OPEN_ROW_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
      FROM public.nte_so_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      ORDER BY label
      LIMIT 200
    `,
    loadOpsCatalogsLite(q),
  ]);

  const combined = isCombinedScope(q);
  const prodSlices: { label: string; value: number; tenant?: string }[] = [];
  for (let i = 0; i < prodRows.length; i++) {
    prodSlices.push(
      withTenantField(
        { label: text(prodRows[i].prod, "Unknown"), value: num(prodRows[i].qty_bo) },
        tenantTagOf(prodRows[i]),
        combined
      )
    );
  }

  const boByMonth: { yearmonth: string; bo: number }[] = [];
  for (let i = 0; i < monthRows.length; i++) {
    const rate = clampRate(num(monthRows[i].qty_bo), num(monthRows[i].qty_ord));
    boByMonth.push({ yearmonth: text(monthRows[i].yearmonth), bo: rate == null ? 0 : rate * 100 });
  }

  const openOrders: {
    orderNum: string;
    customer: string;
    prod: string;
    warehouse: string;
    writer: string;
    branch: string;
    date: string;
    orderAge: number;
    qtyBo: number;
    openAmt: number;
  }[] = [];
  const orderSeen: Record<string, boolean> = {};
  let uniqueOrders = 0;
  let totalAge = 0;
  let totalOpen = 0;
  let totalQty = 0;
  let totalMatching = 0;
  for (let i = 0; i < openRows.length; i++) {
    const tenant = tenantTagOf(openRows[i]);
    const row = withTenantField(
      {
        orderNum: text(openRows[i].order_num, "Unknown"),
        customer: text(openRows[i].customer, "Unknown"),
        prod: text(openRows[i].prod, "Unknown"),
        warehouse: text(openRows[i].warehouse, "Unknown"),
        writer: text(openRows[i].writer, "Unknown"),
        branch: text(openRows[i].branch, "Unknown"),
        date: isoDay(openRows[i].ord_date),
        orderAge: num(openRows[i].order_age),
        qtyBo: num(openRows[i].qty_bo),
        openAmt: num(openRows[i].open_amt),
      },
      tenant,
      combined
    );
    openOrders.push(row);
    const orderKey = masterKey(tenant, row.orderNum);
    if (!orderSeen[orderKey]) {
      orderSeen[orderKey] = true;
      uniqueOrders += 1;
    }
    totalAge += row.orderAge;
    totalOpen += row.openAmt;
    totalQty += row.qtyBo;
    if (i === 0) totalMatching = num(openRows[i].total_rows);
  }

  const catalogsOut = catalogs;
  catalogsOut.writers = mergeLabels(catalogs.writers, labels(soWriterRows, "label"));

  const byWhse: { warehouse: string; qtyBo: number }[] = [];
  for (let i = 0; i < whseRows.length; i++) {
    byWhse.push({ warehouse: text(whseRows[i].warehouse, "Unknown"), qtyBo: num(whseRows[i].qty_bo) });
  }
  byWhse.sort((a, b) => sortWhse(a.warehouse, b.warehouse));

  return {
    catalogs: catalogsOut,
    ruleNote:
      "Backorder qty and rate come from invoiced lines (qty backordered ÷ qty ordered, clamped 0–100%). The open-backorders table is live sales-order lines still short (qty backordered > 0), oldest first — not a dump of every open order header.",
    byWarehouse: byWhse,
    byProd: groupTopN(prodSlices, TOP_N),
    boByMonth: boByMonth,
    openOrders: openOrders,
    totals: {
      orders: uniqueOrders,
      lines: openOrders.length,
      matchingLines: totalMatching,
      orderAge: openOrders.length ? totalAge / openOrders.length : 0,
      openAmt: totalOpen,
      qtyBo: totalQty,
    },
  };
}

export async function loadWriters(q: OpsQuery) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;

  const [writerRows, writerLineRows, monthRows, monthHeaderRows, catalogs] = await Promise.all([
    sql`
      SELECT
        TRIM(h.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as writer,
        COUNT(*)::numeric as orders
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date >= ${startDate}::date)
        AND (${endDate}::date IS NULL OR h.inv_date::date < (${endDate}::date + INTERVAL '1 day'))
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) = LOWER(${writer}))
        AND (
          ${warehouse}::text IS NULL
          OR LOWER(
            CASE
              WHEN NULLIF(TRIM(h.whse), '') IS NULL THEN 'Unknown'
              WHEN TRIM(h.whse) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(h.whse), '0'), ''), '0')
              ELSE TRIM(h.whse)
            END
          ) = LOWER(${warehouse})
        )
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1, 2
      ORDER BY orders DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TRIM(d.tenant_id::text) as tenant_tag,
        COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as writer,
        COUNT(*)::numeric as lines
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND (${startDate}::date IS NULL OR h.inv_date::date >= ${startDate}::date)
        AND (${endDate}::date IS NULL OR h.inv_date::date < (${endDate}::date + INTERVAL '1 day'))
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
      GROUP BY 1, 2
      ORDER BY lines DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as lines,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_bo,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as qty_ord
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      ORDER BY 1
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date >= ${startDate}::date)
        AND (${endDate}::date IS NULL OR h.inv_date::date < (${endDate}::date + INTERVAL '1 day'))
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) = LOWER(${writer}))
        AND (
          ${warehouse}::text IS NULL
          OR LOWER(
            CASE
              WHEN NULLIF(TRIM(h.whse), '') IS NULL THEN 'Unknown'
              WHEN TRIM(h.whse) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(h.whse), '0'), ''), '0')
              ELSE TRIM(h.whse)
            END
          ) = LOWER(${warehouse})
        )
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      GROUP BY 1
      ORDER BY 1
    `,
    loadOpsCatalogsLite(q),
  ]);

  const combinedWriters = isCombinedScope(q);
  const orderSlices: { label: string; value: number; tenant?: string }[] = [];
  const lineSlices: { label: string; value: number; tenant?: string }[] = [];
  for (let i = 0; i < writerRows.length; i++) {
    orderSlices.push(
      withTenantField(
        { label: text(writerRows[i].writer, "Unknown"), value: num(writerRows[i].orders) },
        tenantTagOf(writerRows[i]),
        combinedWriters
      )
    );
  }
  for (let i = 0; i < writerLineRows.length; i++) {
    lineSlices.push(
      withTenantField(
        { label: text(writerLineRows[i].writer, "Unknown"), value: num(writerLineRows[i].lines) },
        tenantTagOf(writerLineRows[i]),
        combinedWriters
      )
    );
  }

  const invoiceMap: Record<string, number> = {};
  for (let i = 0; i < monthHeaderRows.length; i++) {
    invoiceMap[text(monthHeaderRows[i].yearmonth)] = num(monthHeaderRows[i].invoices);
  }
  const monthly: { yearmonth: string; orders: number; lines: number; bo: number }[] = [];
  const seenMonth: Record<string, boolean> = {};
  for (let i = 0; i < monthRows.length; i++) {
    const yearmonth = text(monthRows[i].yearmonth);
    seenMonth[yearmonth] = true;
    const rate = clampRate(num(monthRows[i].qty_bo), num(monthRows[i].qty_ord));
    monthly.push({
      yearmonth: yearmonth,
      orders: invoiceMap[yearmonth] || 0,
      lines: num(monthRows[i].lines),
      bo: rate == null ? 0 : rate * 100,
    });
  }
  for (let i = 0; i < monthHeaderRows.length; i++) {
    const yearmonth = text(monthHeaderRows[i].yearmonth);
    if (seenMonth[yearmonth]) continue;
    monthly.push({ yearmonth: yearmonth, orders: num(monthHeaderRows[i].invoices), lines: 0, bo: 0 });
  }
  monthly.sort((a, b) => a.yearmonth.localeCompare(b.yearmonth));

  return {
    catalogs: catalogs,
    ruleNote:
      "Writer is the order writer name. Orders are distinct invoices; lines are invoice line items. Monthly orders and lines show the productivity trend. Backorder rate is shown from 0–100%.",
    ordersByWriter: groupTopN(orderSlices, TOP_N),
    linesByWriter: groupTopN(lineSlices, TOP_N),
    monthly: monthly,
  };
}

const CYCLE_BIN_ORDER = [
  "0-3",
  "3-6",
  "6-9",
  "9-12",
  "12-15",
  "15-21",
  "21-27",
  "27-33",
  "33-39",
  "39-45",
  "45-51",
  "51+",
];

export async function loadCycleTimes(q: OpsQuery) {
  const sql = getSql();
  const tags = tenantTagsFrom(q);
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;

  const [cyclePack, lineMonth, catalogs] = await Promise.all([
    sql`
      WITH dated AS (
        SELECT
          TRIM(h.tenant_id::text) as tenant_tag,
          NULLIF(TRIM(h.invoice_num), '') as invoice_num,
          COALESCE(NULLIF(TRIM(h.cust_nm), ''), NULLIF(TRIM(h.cust_num), ''), NULLIF(TRIM(h.invoice_num), ''), 'Unknown') as customer,
          COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as writer,
          CASE
            WHEN NULLIF(TRIM(h.whse), '') IS NULL THEN 'Unknown'
            WHEN TRIM(h.whse) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(h.whse), '0'), ''), '0')
            ELSE TRIM(h.whse)
          END as warehouse,
          h.inv_date::date as inv_day,
          CASE
            WHEN NULLIF(TRIM(h.manifest_date::text), '') IS NULL THEN NULL
            WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.manifest_date::text)::timestamp::date
            WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.manifest_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.manifest_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.manifest_date::text) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as manifest_day,
          CASE
            WHEN NULLIF(TRIM(h.post_date::text), '') IS NULL THEN NULL
            WHEN TRIM(h.post_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date::text)::timestamp::date
            WHEN TRIM(h.post_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.post_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.post_date::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.post_date::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.post_date::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.post_date::text) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as post_day,
          CASE
            WHEN NULLIF(TRIM(h.post_date_2::text), '') IS NULL THEN NULL
            WHEN TRIM(h.post_date_2::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date_2::text)::timestamp::date
            WHEN TRIM(h.post_date_2::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.post_date_2::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.post_date_2::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.post_date_2::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.post_date_2::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.post_date_2::text) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as post2_day
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) = LOWER(${writer}))
          AND (
            ${warehouse}::text IS NULL
            OR LOWER(
              CASE
                WHEN NULLIF(TRIM(h.whse), '') IS NULL THEN 'Unknown'
                WHEN TRIM(h.whse) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(h.whse), '0'), ''), '0')
                ELSE TRIM(h.whse)
              END
            ) = LOWER(${warehouse})
          )
      ),
      cycled AS (
        SELECT
          tenant_tag,
          invoice_num,
          customer,
          writer,
          warehouse,
          ABS(inv_day - ship_day)::numeric as cycle_days
        FROM (
          SELECT
            tenant_tag,
            invoice_num,
            customer,
            writer,
            warehouse,
            inv_day,
            COALESCE(manifest_day, post_day, post2_day) as ship_day
          FROM dated
        ) s
        WHERE ship_day IS NOT NULL
      )
      SELECT
        COALESCE(AVG(cycle_days) FILTER (WHERE cycle_days <= ${CYCLE_TYPICAL_MAX}), 0) as typical_avg,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days <= ${CYCLE_TYPICAL_MAX}), 0) as typical_n,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days > ${CYCLE_TYPICAL_MAX}), 0) as outlier_n,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days = 0), 0) as same_day_n,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days BETWEEN 1 AND 3), 0) as d1_3,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days BETWEEN 4 AND 7), 0) as d4_7,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days BETWEEN 8 AND 30), 0) as d8_30,
        COUNT(*)::numeric as dated_n,
        (
          SELECT COALESCE(json_agg(h), '[]'::json)
          FROM (
            SELECT
              CASE
                WHEN cycle_days < 3 THEN '0-3'
                WHEN cycle_days < 6 THEN '3-6'
                WHEN cycle_days < 9 THEN '6-9'
                WHEN cycle_days < 12 THEN '9-12'
                WHEN cycle_days < 15 THEN '12-15'
                WHEN cycle_days < 21 THEN '15-21'
                WHEN cycle_days < 27 THEN '21-27'
                WHEN cycle_days < 33 THEN '27-33'
                WHEN cycle_days < 39 THEN '33-39'
                WHEN cycle_days < 45 THEN '39-45'
                WHEN cycle_days < 51 THEN '45-51'
                ELSE '51+'
              END as label,
              COUNT(*)::numeric as n
            FROM cycled
            GROUP BY 1
          ) h
        ) as histogram,
        (
          SELECT COALESCE(json_agg(l), '[]'::json)
          FROM (
            SELECT tenant_tag, invoice_num as order_num, customer, writer, warehouse, cycle_days
            FROM cycled
            WHERE cycle_days > 0 AND cycle_days <= ${CYCLE_TYPICAL_MAX}
            ORDER BY cycle_days DESC, invoice_num
            LIMIT 12
          ) l
        ) as largest,
        (
          SELECT COALESCE(json_agg(o), '[]'::json)
          FROM (
            SELECT tenant_tag, invoice_num as order_num, customer, writer, warehouse, cycle_days
            FROM cycled
            WHERE cycle_days > ${CYCLE_TYPICAL_MAX}
            ORDER BY cycle_days DESC, invoice_num
            LIMIT 12
          ) o
        ) as outliers
      FROM cycled
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as lines
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text) AND TRIM(h.tenant_id::text) = ANY(${tags}::text[])
      WHERE 1=1
      AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tags}::text[])
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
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
      ORDER BY 1
    `,
    loadOpsCatalogsLite(q),
  ]);

  const pack = cyclePack[0] || {};
  const histRows = Array.isArray(pack.histogram) ? pack.histogram : [];
  const typicalRows = Array.isArray(pack.largest) ? pack.largest : [];
  const outlierRows = Array.isArray(pack.outliers) ? pack.outliers : [];

  const binMap: Record<string, number> = {};
  for (let i = 0; i < histRows.length; i++) {
    binMap[text(histRows[i].label)] = num(histRows[i].n);
  }
  const histogram: { label: string; value: number }[] = [];
  for (let i = 0; i < CYCLE_BIN_ORDER.length; i++) {
    const label = CYCLE_BIN_ORDER[i];
    histogram.push({ label: label, value: binMap[label] || 0 });
  }

  const combined = isCombinedScope(q);
  const largest: { orderNum: string; customer: string; writer: string; warehouse: string; days: number; tenant?: string }[] = [];
  for (let i = 0; i < typicalRows.length; i++) {
    largest.push(
      withTenantField(
        {
          orderNum: text(typicalRows[i].order_num, "Unknown"),
          customer: text(typicalRows[i].customer, "Unknown"),
          writer: text(typicalRows[i].writer, "Unknown"),
          warehouse: text(typicalRows[i].warehouse, "Unknown"),
          days: num(typicalRows[i].cycle_days),
        },
        tenantTagOf(typicalRows[i]),
        combined
      )
    );
  }
  const outliers: { orderNum: string; customer: string; writer: string; warehouse: string; days: number; tenant?: string }[] = [];
  for (let i = 0; i < outlierRows.length; i++) {
    outliers.push(
      withTenantField(
        {
          orderNum: text(outlierRows[i].order_num, "Unknown"),
          customer: text(outlierRows[i].customer, "Unknown"),
          writer: text(outlierRows[i].writer, "Unknown"),
          warehouse: text(outlierRows[i].warehouse, "Unknown"),
          days: num(outlierRows[i].cycle_days),
        },
        tenantTagOf(outlierRows[i]),
        combined
      )
    );
  }

  const typicalAvg = num(pack.typical_avg);
  const typicalN = num(pack.typical_n);
  const outlierN = num(pack.outlier_n);
  const sameDayN = num(pack.same_day_n);
  const datedN = num(pack.dated_n);
  const gaugeMax = 30;

  const lines: { yearmonth: string; lines: number }[] = [];
  for (let i = 0; i < lineMonth.length; i++) {
    lines.push({ yearmonth: text(lineMonth[i].yearmonth), lines: num(lineMonth[i].lines) });
  }

  return {
    catalogs: catalogs,
    ruleNote:
      "Invoices have no original order date. Cycle is days between invoice date and the first parsed ship/post date (manifest, post, or post_date_2). Rows with no ship/post date are excluded. Typical figures use cycles of 30 days or less; longer invoices are listed as outliers.",
    kpis: {
      typicalAvg: typicalAvg,
      typicalN: typicalN,
      outlierN: outlierN,
      sameDayN: sameDayN,
      datedN: datedN,
      d1to3: num(pack.d1_3),
      d4to7: num(pack.d4_7),
      d8to30: num(pack.d8_30),
      gaugeMax: gaugeMax,
    },
    histogram: histogram,
    largest: largest,
    outliers: outliers,
    lines: lines,
  };
}
