// @ts-nocheck
import { getSql } from "./db";
import {
  AGED_OPEN_DAYS,
  CYCLE_TYPICAL_MAX,
  EXCEPTION_ROW_MAX,
  EXPORT_ROW_MAX,
  OPEN_ROW_MAX,
  RECENT_DEMAND_DAYS,
  TOP_N,
  clampRate,
  groupTopN,
  isoDay,
  labels,
  num,
  text,
  trendLabel,
  type OpsQuery,
} from "./opsQuery";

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
  const companyTag = q.companyTag == null ? null : q.companyTag;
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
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

export async function loadOverview(q: OpsQuery) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const soStartDate = q.soStartDate;
  const soEndDate = q.soEndDate;
  const kpiStart = q.kpiStart;
  const kpiEnd = q.kpiEnd;
  const prevStart = q.prevStart;
  const prevEnd = q.prevEnd;

  const [lineMonth, headerMonth, kpiRows, soRows, catalogs] = await Promise.all([
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_shp,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo,
        COUNT(*)::numeric as lines
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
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
      GROUP BY 1
      ORDER BY 1
    `,
    sql`
      SELECT
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as shp,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as ord,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as bo,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as prev_shp,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as prev_ord,
        COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${prevStart}::date AND ${prevEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as prev_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${prevStart}::date AND ${kpiEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
        AND (${soStartDate}::date IS NULL OR ord_date BETWEEN ${soStartDate}::date AND ${soEndDate}::date)
      GROUP BY 1
      ORDER BY 1
    `,
    loadOpsCatalogs(q),
  ]);

  const invoiceMap: Record<string, number> = {};
  for (let i = 0; i < headerMonth.length; i++) {
    invoiceMap[text(headerMonth[i].yearmonth)] = num(headerMonth[i].invoices);
  }

  const rates: { yearmonth: string; fill: number; bo: number; invoices: number }[] = [];
  for (let i = 0; i < lineMonth.length; i++) {
    const ym = text(lineMonth[i].yearmonth);
    const ord = num(lineMonth[i].qty_ord);
    const fill = clampRate(num(lineMonth[i].qty_shp), ord);
    const bo = clampRate(num(lineMonth[i].qty_bo), ord);
    rates.push({
      yearmonth: ym,
      fill: fill == null ? 0 : fill * 100,
      bo: bo == null ? 0 : bo * 100,
      invoices: invoiceMap[ym] || 0,
    });
  }

  const invoiceSeries: { yearmonth: string; invoices: number }[] = [];
  for (let i = 0; i < headerMonth.length; i++) {
    invoiceSeries.push({
      yearmonth: text(headerMonth[i].yearmonth),
      invoices: num(headerMonth[i].invoices),
    });
  }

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

  const kpi = kpiRows[0] || {};
  const fill = clampRate(num(kpi.shp), num(kpi.ord));
  const bo = clampRate(num(kpi.bo), num(kpi.ord));
  const prevFill = clampRate(num(kpi.prev_shp), num(kpi.prev_ord));
  const prevBo = clampRate(num(kpi.prev_bo), num(kpi.prev_ord));
  const fillTrend = trendLabel(fill, prevFill, q.vsLabel);
  const boTrend = trendLabel(bo, prevBo, q.vsLabel);
  const avgAge = ageN ? ageSum / ageN : null;

  return {
    catalogs: catalogs,
    kpiLabel: q.kpiLabel,
    vsLabel: q.vsLabel,
    ruleNote:
      "Fill = qty shipped ÷ qty ordered, clamped 0–100% (not the broken Power BI card). Backorder rate = QTY.BO ÷ ORIG.ORD.QTY. Invoice counts come from nte_invoice_h. Avg order age is days open on the live nte_so_h extract (invoices have no order date).",
    kpis: {
      fillRate: fill,
      backorderRate: bo,
      avgOrderAge: avgAge,
      fillTrend: fillTrend.text,
      fillTrendUp: fillTrend.up,
      boTrend: boTrend.text,
      boTrendUp: boTrend.up === false,
      ordered: num(kpi.ord),
      shipped: num(kpi.shp),
      boQty: num(kpi.bo),
    },
    rates: rates,
    invoices: invoiceSeries,
    orderAge: ageSeries,
  };
}

export async function loadBackorders(q: OpsQuery) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const startDate = q.startDate;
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
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      HAVING COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) > 0
      ORDER BY qty_bo DESC
      LIMIT 40
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      HAVING COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) > 0
      ORDER BY qty_bo DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) as qty_bo,
        (
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
          * COALESCE(
              NULLIF(REGEXP_REPLACE(TRIM(d."NET.PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
              NULLIF(REGEXP_REPLACE(TRIM(d."PRICE"), '[,[:space:]]', '', 'g'), '')::numeric,
              0
            )
        ) as open_amt,
        COUNT(*) OVER() as total_rows
      FROM public.nte_so_d d
      INNER JOIN (
        SELECT
          h.*,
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
      ) h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '')
      WHERE COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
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
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) DESC,
        NULLIF(TRIM(d."ORDER#"), ''),
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown')
      LIMIT ${OPEN_ROW_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
      FROM public.nte_so_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
      LIMIT 200
    `,
    loadOpsCatalogs(q),
  ]);

  const prodSlices: { label: string; value: number }[] = [];
  for (let i = 0; i < prodRows.length; i++) {
    prodSlices.push({ label: text(prodRows[i].prod, "Unknown"), value: num(prodRows[i].qty_bo) });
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
    const row = {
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
    };
    openOrders.push(row);
    if (!orderSeen[row.orderNum]) {
      orderSeen[row.orderNum] = true;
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
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;

  const [writerRows, monthRows, catalogs] = await Promise.all([
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as writer,
        COUNT(DISTINCT h.invoice_num)::numeric as orders,
        COUNT(*)::numeric as lines,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ORDER BY orders DESC
      LIMIT 40
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(DISTINCT h.invoice_num)::numeric as orders,
        COUNT(*)::numeric as lines,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
    loadOpsCatalogs(q),
  ]);

  const orderSlices: { label: string; value: number }[] = [];
  const lineSlices: { label: string; value: number }[] = [];
  for (let i = 0; i < writerRows.length; i++) {
    const name = text(writerRows[i].writer, "Unknown");
    orderSlices.push({ label: name, value: num(writerRows[i].orders) });
    lineSlices.push({ label: name, value: num(writerRows[i].lines) });
  }

  const monthly: { yearmonth: string; orders: number; lines: number; bo: number }[] = [];
  for (let i = 0; i < monthRows.length; i++) {
    const rate = clampRate(num(monthRows[i].qty_bo), num(monthRows[i].qty_ord));
    monthly.push({
      yearmonth: text(monthRows[i].yearmonth),
      orders: num(monthRows[i].orders),
      lines: num(monthRows[i].lines),
      bo: rate == null ? 0 : rate * 100,
    });
  }

  return {
    catalogs: catalogs,
    ruleNote:
      "Writer is COALESCE(writer_name, ord_entby). Orders = distinct invoices; lines = invoice detail rows. Monthly orders + lines is the productivity trend (not a second copy of the writer bars). Backorder rate is clamped 0–100%.",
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
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const startDate = q.startDate;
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
        AND ((${productLine}::text IS NULL AND ${priceGroup}::text IS NULL) OR EXISTS (
          SELECT 1 FROM public.nte_invoice_d ddim
          WHERE ddim."INVOICE#" = h.invoice_num
            AND (${companyTag}::text IS NULL OR TRIM(ddim.tenant_id::text) = ${companyTag})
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
          invoice_num,
          customer,
          writer,
          warehouse,
          ABS(inv_day - ship_day)::numeric as cycle_days
        FROM (
          SELECT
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
            SELECT invoice_num as order_num, customer, writer, warehouse, cycle_days
            FROM cycled
            WHERE cycle_days > 0 AND cycle_days <= ${CYCLE_TYPICAL_MAX}
            ORDER BY cycle_days DESC, invoice_num
            LIMIT 12
          ) l
        ) as largest,
        (
          SELECT COALESCE(json_agg(o), '[]'::json)
          FROM (
            SELECT invoice_num as order_num, customer, writer, warehouse, cycle_days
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
    loadOpsCatalogs(q),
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

  const largest: { orderNum: string; customer: string; writer: string; warehouse: string; days: number }[] = [];
  for (let i = 0; i < typicalRows.length; i++) {
    largest.push({
      orderNum: text(typicalRows[i].order_num, "Unknown"),
      customer: text(typicalRows[i].customer, "Unknown"),
      writer: text(typicalRows[i].writer, "Unknown"),
      warehouse: text(typicalRows[i].warehouse, "Unknown"),
      days: num(typicalRows[i].cycle_days),
    });
  }
  const outliers: { orderNum: string; customer: string; writer: string; warehouse: string; days: number }[] = [];
  for (let i = 0; i < outlierRows.length; i++) {
    outliers.push({
      orderNum: text(outlierRows[i].order_num, "Unknown"),
      customer: text(outlierRows[i].customer, "Unknown"),
      writer: text(outlierRows[i].writer, "Unknown"),
      warehouse: text(outlierRows[i].warehouse, "Unknown"),
      days: num(outlierRows[i].cycle_days),
    });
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

type WarehouseException = {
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

function exceptionRows(
  demand: { prod: string; warehouse: string; ordered: number; shipped: number; bo: number }[],
  stock: Record<string, { oh: number; committed: number; onPo: number; avail: number; rank: string }>
) {
  const rows: WarehouseException[] = [];
  for (let i = 0; i < demand.length; i++) {
    const d = demand[i];
    const key = d.prod + "\t" + d.warehouse;
    const s = stock[key] || { oh: 0, committed: 0, onPo: 0, avail: 0, rank: "" };
    const shortQty = Math.max(0, d.bo - Math.max(0, s.avail));
    const zeroOh = s.oh <= 0 && (d.bo > 0 || d.ordered > 0);
    const unavail = s.avail <= 0 && (d.bo > 0 || d.ordered > 0);
    if (!zeroOh && !unavail && !(shortQty > 0)) continue;
    const reasons: string[] = [];
    if (zeroOh) reasons.push("OH=0");
    if (unavail) reasons.push("Avail≤0");
    if (shortQty > 0) reasons.push("Short vs BO");
    rows.push({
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
    });
  }
  rows.sort((a, b) => b.shortQty - a.shortQty || b.bo - a.bo || b.ordered - a.ordered);
  return rows;
}

export async function loadWarehouse(q: OpsQuery, options?: { limit?: number }) {
  const sql = getSql();
  const companyTag = q.companyTag == null ? null : q.companyTag;
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const productLine = q.productLine;
  const priceGroup = q.priceGroup;
  const warehouse = q.warehouse;
  const writer = q.writer;
  const soStartDate = q.soStartDate;
  const soEndDate = q.soEndDate;
  const limit = options && options.limit ? options.limit : EXCEPTION_ROW_MAX;

  const [statusRows, demandRows, heatInv, agedRows, catalogs] = await Promise.all([
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(s.prod_num), ''), 'Unknown') as prod,
        CASE
          WHEN NULLIF(TRIM(s.whse_num), '') IS NULL THEN 'Unknown'
          WHEN TRIM(s.whse_num) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(s.whse_num), '0'), ''), '0')
          ELSE TRIM(s.whse_num)
        END as warehouse,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(s.oh), '[,[:space:]]', '', 'g'), '')::numeric, 0) as oh,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(s.comm_av), '[,[:space:]]', '', 'g'), '')::numeric, 0) as committed,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(s.on_po), '[,[:space:]]', '', 'g'), '')::numeric, 0) as on_po,
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(s.avail), '[,[:space:]]', '', 'g'), '')::numeric, 0) as avail,
        COALESCE(NULLIF(TRIM(s.overall_rank), ''), NULLIF(TRIM(s.whse_rank), ''), 'Unranked') as rank
      FROM public.nte_inventory_status s
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(s.tenant_id::text) = ${companyTag})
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
    `,
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_shp,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${RECENT_DEMAND_DAYS}))::date
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
    `,
    sql`
      SELECT
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_shp,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_ord,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
    sql`
      SELECT
        COALESCE(NULLIF(TRIM(d."PROD"), ''), 'Unknown') as prod,
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as warehouse,
        NULLIF(TRIM(h.order_num), '') as order_num,
        GREATEST(0, CURRENT_DATE - ord_date) as order_age,
        COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as qty_bo
      FROM public.nte_so_d d
      INNER JOIN (
        SELECT
          h.*,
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
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
      ) h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '')
      WHERE COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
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
      GROUP BY 1, 2, 3, 4
      HAVING GREATEST(0, CURRENT_DATE - MAX(h.ord_date)) >= ${AGED_OPEN_DAYS}
      ORDER BY 4 DESC
      LIMIT 80
    `,
    loadOpsCatalogs(q),
  ]);

  const stock: Record<string, { oh: number; committed: number; onPo: number; avail: number; rank: string }> = {};
  const heatStock: Record<string, { oh: number; committed: number; onPo: number; avail: number }> = {};
  let totalOh = 0;
  let totalComm = 0;
  let totalPo = 0;
  let totalAvail = 0;

  for (let i = 0; i < statusRows.length; i++) {
    const prod = text(statusRows[i].prod, "Unknown");
    const whse = text(statusRows[i].warehouse, "Unknown");
    const oh = num(statusRows[i].oh);
    const committed = num(statusRows[i].committed);
    const onPo = num(statusRows[i].on_po);
    const avail = num(statusRows[i].avail);
    stock[prod + "\t" + whse] = {
      oh: oh,
      committed: committed,
      onPo: onPo,
      avail: avail,
      rank: text(statusRows[i].rank, "Unranked"),
    };
    if (!heatStock[whse]) heatStock[whse] = { oh: 0, committed: 0, onPo: 0, avail: 0 };
    heatStock[whse].oh += oh;
    heatStock[whse].committed += committed;
    heatStock[whse].onPo += onPo;
    heatStock[whse].avail += avail;
    totalOh += oh;
    totalComm += committed;
    totalPo += onPo;
    totalAvail += avail;
  }

  const demand: { prod: string; warehouse: string; ordered: number; shipped: number; bo: number }[] = [];
  for (let i = 0; i < demandRows.length; i++) {
    demand.push({
      prod: text(demandRows[i].prod, "Unknown"),
      warehouse: text(demandRows[i].warehouse, "Unknown"),
      ordered: num(demandRows[i].qty_ord),
      shipped: num(demandRows[i].qty_shp),
      bo: num(demandRows[i].qty_bo),
    });
  }

  const allExceptions = exceptionRows(demand, stock);
  const exceptions = allExceptions.slice(0, limit);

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
  }
  heat.sort((a, b) => sortWhse(a.warehouse, b.warehouse));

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
    const prod = text(agedRows[i].prod, "Unknown");
    const whse = text(agedRows[i].warehouse, "Unknown");
    const st = stock[prod + "\t" + whse] || { oh: 0, committed: 0, onPo: 0, avail: 0, rank: "" };
    if (st.avail > 0 && st.oh > 0) continue;
    aging.push({
      orderNum: text(agedRows[i].order_num, "Unknown"),
      prod: prod,
      warehouse: whse,
      orderAge: num(agedRows[i].order_age),
      bo: num(agedRows[i].qty_bo),
      oh: st.oh,
      avail: st.avail,
      onPo: st.onPo,
    });
  }

  let readyOh = 0;
  let readyNeed = 0;
  for (let i = 0; i < demand.length; i++) {
    const d = demand[i];
    const st = stock[d.prod + "\t" + d.warehouse];
    const need = Math.max(d.bo, 0);
    readyNeed += need;
    readyOh += Math.min(need, st ? Math.max(0, st.avail) : 0);
  }
  const fillFromStock = clampRate(readyOh, readyNeed);

  return {
    catalogs: catalogs,
    ruleNote:
      "Readiness joins last-90-day invoiced demand (and live SO backorders) to nte_inventory_status. Exception SKUs are recently ordered or backordered with OH=0 or avail≤0. Aged rows are open SO lines with QTY.BO still short after 14+ days.",
    kpis: {
      exceptionSkus: allExceptions.length,
      fillFromStock: fillFromStock,
      totalOh: totalOh,
      totalCommitted: totalComm,
      totalOnPo: totalPo,
      totalAvail: totalAvail,
      agedShort: aging.length,
    },
    heat: heat,
    exceptions: exceptions,
    totalExceptions: allExceptions.length,
    aging: aging.slice(0, 20),
    coverDays: RECENT_DEMAND_DAYS,
  };
}

export async function warehouseExportRows(q: OpsQuery) {
  const built = await loadWarehouse(q, { limit: EXPORT_ROW_MAX });
  return built.exceptions;
}
