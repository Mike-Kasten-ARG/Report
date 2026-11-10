// @ts-nocheck
import { getSql } from "./db";
import { clampRate, labels, num, opsInvoiceScanStart, text, type OpsQuery } from "./opsQuery";
import { OPS_OVERVIEW_RULE } from "./opsOverviewCore";
import { resolveScopedTenantTags } from "./tenantScopeQuery";

function sortWhse(a: string, b: string) {
  const an = parseInt(a, 10);
  const bn = parseInt(b, 10);
  if (Number.isFinite(an) && Number.isFinite(bn) && String(an) === a && String(bn) === b) return an - bn;
  return a.localeCompare(b);
}

/**
 * Catalogs + LMTD/LYTD trend + avg order age + extra chart months.
 * Invoice scans use opsInvoiceScanStart (same book as core KPIs), not the
 * 3-year sidebar default. Avg order age is live open SOs (not the invoice
 * year/month window). Header-driven joins, nested REPLACE, no SELECT *.
 */
export async function loadOverviewSlices(q: OpsQuery) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const tenantTags = resolveScopedTenantTags(q);
  const startDate = opsInvoiceScanStart(q);
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const prevStart = q.prevStart;
  const prevEnd = q.prevEnd;

  const [lineMonth, headerMonth, prevRows, soRows, writerRows] = await Promise.all([
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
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
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${startDate}::date
        AND h.inv_date::date < (${endDate}::date + INTERVAL '1 day')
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
      ORDER BY 1, 2
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as invoices
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${startDate}::date
        AND h.inv_date::date < (${endDate}::date + INTERVAL '1 day')
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
        AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown')) = LOWER(${writer}))
        AND (
          ${warehouse}::text IS NULL
          OR EXISTS (
            SELECT 1 FROM public.nte_invoice_d dwh
            WHERE dwh."INVOICE#" = h.invoice_num
              AND TRIM(dwh."PROD") IS DISTINCT FROM 'SP'
              AND TRIM(dwh.tenant_id::text) = ANY(${tenantTags}::text[])
              AND LOWER(
                CASE
                  WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(dwh."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
                  WHEN TRIM(COALESCE(NULLIF(TRIM(dwh."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(dwh."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
                  ELSE TRIM(COALESCE(NULLIF(TRIM(dwh."LINE.ITEM.WHSE"), ''), h.whse))
                END
              ) = LOWER(${warehouse})
          )
        )
      GROUP BY 1
      ORDER BY 1
    `,
    sql`
      SELECT
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as prev_shp,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as prev_ord,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as prev_bo
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${prevStart}::date
        AND h.inv_date::date < (${prevEnd}::date + INTERVAL '1 day')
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
    `,
    sql`
      SELECT
        TO_CHAR(ord_date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as orders,
        COALESCE(AVG(GREATEST(0, CURRENT_DATE - ord_date)), 0) as avg_age
      FROM (
        SELECT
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
          AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          AND NULLIF(TRIM(h."date"), '') IS NOT NULL
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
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
      ) x
      WHERE ord_date IS NOT NULL
      GROUP BY 1
      ORDER BY 1
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${startDate}::date
        AND h.inv_date::date < (${endDate}::date + INTERVAL '1 day')
        AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
          AND TRIM(ddim."PROD") IS DISTINCT FROM 'SP'
            AND TRIM(ddim.tenant_id::text) = ANY(${tenantTags}::text[])
            AND (${productLine}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PROD.LINE"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${productLine}::text, ',')) AS x))
            AND (${priceGroup}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(ddim."PRICE.GROUP"), ''), 'Unknown')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${priceGroup}::text, ',')) AS x))
        ))
      ORDER BY label
      LIMIT 200
    `,
  ]);

  const invoiceMap: Record<string, number> = {};
  const yearMonths: string[] = [];
  const invoiceSeries: { yearmonth: string; invoices: number }[] = [];
  for (let i = 0; i < headerMonth.length; i++) {
    const ym = text(headerMonth[i].yearmonth);
    invoiceMap[ym] = num(headerMonth[i].invoices);
    invoiceSeries.push({ yearmonth: ym, invoices: num(headerMonth[i].invoices) });
    if (ym && yearMonths.indexOf(ym) < 0) yearMonths.push(ym);
  }

  const rates: { yearmonth: string; fillPct: number; bo: number; invoices: number }[] = [];
  const monthQty: Record<string, { shp: number; ord: number; bo: number }> = {};
  const warehouseSet: string[] = [];
  for (let i = 0; i < lineMonth.length; i++) {
    const ym = text(lineMonth[i].yearmonth);
    const whse = text(lineMonth[i].warehouse, "Unknown");
    if (whse && warehouseSet.indexOf(whse) < 0) warehouseSet.push(whse);
    if (!monthQty[ym]) monthQty[ym] = { shp: 0, ord: 0, bo: 0 };
    monthQty[ym].shp += num(lineMonth[i].qty_shp);
    monthQty[ym].ord += num(lineMonth[i].qty_ord);
    monthQty[ym].bo += num(lineMonth[i].qty_bo);
    if (ym && yearMonths.indexOf(ym) < 0) yearMonths.push(ym);
  }
  const monthKeys = Object.keys(monthQty).sort();
  for (let i = 0; i < monthKeys.length; i++) {
    const ym = monthKeys[i];
    const row = monthQty[ym];
    const fill = clampRate(row.shp, row.ord);
    const bo = clampRate(row.bo, row.ord);
    rates.push({
      yearmonth: ym,
      fillPct: fill == null ? 0 : fill * 100,
      bo: bo == null ? 0 : bo * 100,
      invoices: invoiceMap[ym] || 0,
    });
  }
  yearMonths.sort();

  const ageSeries: { yearmonth: string; avgAge: number }[] = [];
  let ageSum = 0;
  let ageN = 0;
  for (let i = 0; i < soRows.length; i++) {
    const avgAge = num(soRows[i].avg_age);
    const orders = num(soRows[i].orders);
    ageSeries.push({ yearmonth: text(soRows[i].yearmonth), avgAge: avgAge });
    ageSum += avgAge * orders;
    ageN += orders;
  }

  const prev = prevRows[0] || {};
  const prevFill = clampRate(num(prev.prev_shp), num(prev.prev_ord));
  const prevBo = clampRate(num(prev.prev_bo), num(prev.prev_ord));
  const avgAge = ageN ? ageSum / ageN : null;

  return {
    partial: "slices",
    catalogs: {
      warehouses: warehouseSet.sort(sortWhse),
      writers: labels(writerRows, "label"),
      yearMonths: yearMonths,
    },
    kpiLabel: q.kpiLabel,
    vsLabel: q.vsLabel,
    ruleNote: OPS_OVERVIEW_RULE,
    kpis: {
      avgOrderAge: avgAge,
      prevFill: prevFill,
      prevBo: prevBo,
    },
    rates: rates,
    invoices: invoiceSeries,
    orderAge: ageSeries,
  };
}
