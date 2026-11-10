// @ts-nocheck
import { getSql } from "./db";
import { clampRate, num, text, type OpsQuery } from "./opsQuery";
import { emptyOpsOverviewChrome } from "./opsOverviewMode";
import { resolveScopedTenantTags } from "./tenantScopeQuery";

/** Nested REPLACE is far cheaper than REGEXP_REPLACE on every invoice line. */
export const OPS_QTY_SQL = "NULLIF(REPLACE(REPLACE(TRIM(";

export const OPS_OVERVIEW_RULE =
  "Fill rate is quantity shipped ÷ quantity ordered, shown from 0–100%. Backorder rate is quantity backordered ÷ quantity ordered. Invoice counts are booked invoices. Average order age is days open on live sales orders."

export const OPS_CORE_QUERY_CONTRACT = {
  usesRegexpReplace: false,
  usesCountDistinct: false,
  usesCreateIndex: false,
  /** Drive from date-filtered headers, then nested-loop into lines. */
  driveFromInvoiceHeader: true,
  /** Same predicate as #156 — inv_date is text; do not compare the bare column to ::date. */
  invDatePredicate: "h.inv_date::date",
  qty: OPS_QTY_SQL,
  /** First paint scans the KPI window only (MTD/YTD), not the 3-year chart range. */
  scanKpiWindowOnly: true,
  /** LMTD/LYTD trend, catalogs, and SO age fill from slices. KPI-window monthly series ship with core. */
  deferTrendAndCharts: true,
  noSalesOrders: true,
  noCatalogs: true,
};

function overviewKpis(fill: number | null, bo: number | null, ordered: number, shipped: number, boQty: number, extra?: Record<string, unknown>) {
  return Object.assign(
    {
      fillRate: fill,
      backorderRate: bo,
      avgOrderAge: null as number | null,
      fillTrend: undefined as string | undefined,
      fillTrendUp: undefined as boolean | undefined,
      boTrend: undefined as string | undefined,
      boTrendUp: undefined as boolean | undefined,
      ordered: ordered,
      shipped: shipped,
      boQty: boQty,
    },
    extra || {}
  );
}

export function opsOverviewPayload(q: OpsQuery, kpis: Record<string, unknown>, extra?: Record<string, unknown>) {
  return Object.assign(
    emptyOpsOverviewChrome({
      kpiLabel: q.kpiLabel,
      vsLabel: q.vsLabel,
      ruleNote: OPS_OVERVIEW_RULE,
      kpis: kpis,
    }),
    extra || {}
  );
}

/**
 * First-paint Fill & Rates: MTD/YTD fill + backorder from invoice lines in the
 * KPI window only. No 3-year chart scan, no catalogs, no nte_so_h date parse.
 */
export async function loadOverviewCore(q: OpsQuery) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const tenantTags = resolveScopedTenantTags(q);
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const kpiStart = q.kpiStart;
  const kpiEnd = q.kpiEnd;

  const [lineMonth, headerMonth] = await Promise.all([
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as shp,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as ord,
        COALESCE(SUM(COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0)), 0) as bo
      FROM public.nte_invoice_h h
      INNER JOIN public.nte_invoice_d d
        ON d."INVOICE#" = h.invoice_num
        AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
      WHERE 1=1
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${kpiStart}::date
        AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day')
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
        AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= ${kpiStart}::date
        AND h.inv_date::date < (${kpiEnd}::date + INTERVAL '1 day')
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
  ]);

  const invoiceMap: Record<string, number> = {};
  const invoiceSeries: { yearmonth: string; invoices: number }[] = [];
  for (let i = 0; i < headerMonth.length; i++) {
    const ym = text(headerMonth[i].yearmonth);
    invoiceMap[ym] = num(headerMonth[i].invoices);
    invoiceSeries.push({ yearmonth: ym, invoices: num(headerMonth[i].invoices) });
  }

  let ordered = 0;
  let shipped = 0;
  let boQty = 0;
  const rates: { yearmonth: string; fill: number; bo: number; invoices: number }[] = [];
  for (let i = 0; i < lineMonth.length; i++) {
    const ym = text(lineMonth[i].yearmonth);
    const shp = num(lineMonth[i].shp);
    const ord = num(lineMonth[i].ord);
    const boRow = num(lineMonth[i].bo);
    ordered += ord;
    shipped += shp;
    boQty += boRow;
    const fillMonth = clampRate(shp, ord);
    const boMonth = clampRate(boRow, ord);
    rates.push({
      yearmonth: ym,
      fill: fillMonth == null ? 0 : fillMonth * 100,
      bo: boMonth == null ? 0 : boMonth * 100,
      invoices: invoiceMap[ym] || 0,
    });
  }

  const fill = clampRate(shipped, ordered);
  const bo = clampRate(boQty, ordered);

  return opsOverviewPayload(q, overviewKpis(fill, bo, ordered, shipped, boQty), {
    partial: "core",
    rates: rates,
    invoices: invoiceSeries,
  });
}
