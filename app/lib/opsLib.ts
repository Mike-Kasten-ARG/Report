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
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;

  const [whseRows, writerRows, monthRows] = await Promise.all([
    sql`
      SELECT DISTINCT
        CASE
          WHEN NULLIF(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '') IS NULL THEN 'Unknown'
          WHEN TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse)), '0'), ''), '0')
          ELSE TRIM(COALESCE(NULLIF(TRIM(d."LINE.ITEM.WHSE"), ''), h.whse))
        END as label
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      ORDER BY label
      LIMIT 200
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer_name), ''), NULLIF(TRIM(h.ord_entby), ''), 'Unknown') as label
      FROM public.nte_invoice_h h
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      ORDER BY label
      LIMIT 200
    `,
    sql`
      SELECT DISTINCT TO_CHAR(h.inv_date::date, 'YYYY-MM') as label
      FROM public.nte_invoice_h h
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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

export async function loadOverview(q: OpsQuery) {
  const sql = getSql();
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND h.inv_date::date BETWEEN ${prevStart}::date AND ${kpiEnd}::date
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
        WHERE (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
        NULLIF(TRIM(h.order_num), '') as order_num,
        COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
        COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
        ord_date,
        GREATEST(0, CURRENT_DATE - ord_date) as order_age,
        COALESCE(
          NULLIF(REGEXP_REPLACE(TRIM(h.open_amt), '[,[:space:]]', '', 'g'), '')::numeric,
          0
        ) as open_amt
      FROM (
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
        WHERE (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ) h
      WHERE (${soStartDate}::date IS NULL OR ord_date BETWEEN ${soStartDate}::date AND ${soEndDate}::date)
      ORDER BY open_amt DESC NULLS LAST
      LIMIT ${OPEN_ROW_MAX}
    `,
    sql`
      SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
      FROM public.nte_so_h h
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
    branch: string;
    writer: string;
    date: string;
    orderAge: number;
    openAmt: number;
  }[] = [];
  let totalAge = 0;
  let totalOpen = 0;
  for (let i = 0; i < openRows.length; i++) {
    const row = {
      orderNum: text(openRows[i].order_num, "Unknown"),
      branch: text(openRows[i].branch, "Unknown"),
      writer: text(openRows[i].writer, "Unknown"),
      date: isoDay(openRows[i].ord_date),
      orderAge: num(openRows[i].order_age),
      openAmt: num(openRows[i].open_amt),
    };
    openOrders.push(row);
    totalAge += row.orderAge;
    totalOpen += row.openAmt;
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
      "Backorder qty and rate come from invoiced lines (QTY.BO / ORIG.ORD.QTY, clamped 0–100%). The open-order table is live nte_so_h: ORD#, writer, date, age, and OPEN.AMT — invoices have no remaining open amount.",
    byWarehouse: byWhse,
    byProd: groupTopN(prodSlices, TOP_N),
    boByMonth: boByMonth,
    openOrders: openOrders,
    totals: {
      orders: openOrders.length,
      orderAge: openOrders.length ? totalAge / openOrders.length : 0,
      openAmt: totalOpen,
    },
  };
}

export async function loadWriters(q: OpsQuery) {
  const sql = getSql();
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
  const warehouse = q.warehouse;
  const writer = q.writer;

  const [kpiRows, histRows, typicalRows, outlierRows, lineMonth, catalogs] = await Promise.all([
    sql`
      SELECT
        COALESCE(AVG(cycle_days) FILTER (WHERE cycle_days <= ${CYCLE_TYPICAL_MAX}), 0) as typical_avg,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days <= ${CYCLE_TYPICAL_MAX}), 0) as typical_n,
        COALESCE(COUNT(*) FILTER (WHERE cycle_days > ${CYCLE_TYPICAL_MAX}), 0) as outlier_n
      FROM (
        SELECT
          GREATEST(
            0,
            h.inv_date::date - COALESCE(
              CASE
                WHEN NULLIF(TRIM(h.manifest_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.manifest_date::text)::timestamp::date
                ELSE NULL
              END,
              CASE
                WHEN NULLIF(TRIM(h.post_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.post_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date::text)::timestamp::date
                ELSE NULL
              END
            )
          ) as cycle_days
        FROM public.nte_invoice_h h
        WHERE h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ) x
      WHERE cycle_days IS NOT NULL
    `,
    sql`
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
      FROM (
        SELECT
          GREATEST(
            0,
            h.inv_date::date - COALESCE(
              CASE
                WHEN NULLIF(TRIM(h.manifest_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.manifest_date::text)::timestamp::date
                ELSE NULL
              END,
              CASE
                WHEN NULLIF(TRIM(h.post_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.post_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date::text)::timestamp::date
                ELSE NULL
              END
            )
          ) as cycle_days
        FROM public.nte_invoice_h h
        WHERE h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ) x
      WHERE cycle_days IS NOT NULL
      GROUP BY 1
    `,
    sql`
      SELECT order_num, cycle_days
      FROM (
        SELECT
          NULLIF(TRIM(h.invoice_num), '') as order_num,
          GREATEST(
            0,
            h.inv_date::date - COALESCE(
              CASE
                WHEN NULLIF(TRIM(h.manifest_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.manifest_date::text)::timestamp::date
                ELSE NULL
              END,
              CASE
                WHEN NULLIF(TRIM(h.post_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.post_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date::text)::timestamp::date
                ELSE NULL
              END
            )
          ) as cycle_days
        FROM public.nte_invoice_h h
        WHERE h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ) x
      WHERE cycle_days IS NOT NULL AND cycle_days <= ${CYCLE_TYPICAL_MAX}
      ORDER BY cycle_days DESC
      LIMIT 8
    `,
    sql`
      SELECT order_num, cycle_days
      FROM (
        SELECT
          NULLIF(TRIM(h.invoice_num), '') as order_num,
          GREATEST(
            0,
            h.inv_date::date - COALESCE(
              CASE
                WHEN NULLIF(TRIM(h.manifest_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.manifest_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.manifest_date::text)::timestamp::date
                ELSE NULL
              END,
              CASE
                WHEN NULLIF(TRIM(h.post_date::text), '') IS NULL THEN NULL
                WHEN TRIM(h.post_date::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.post_date::text)::timestamp::date
                ELSE NULL
              END
            )
          ) as cycle_days
        FROM public.nte_invoice_h h
        WHERE h.inv_date IS NOT NULL
          AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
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
      ) x
      WHERE cycle_days IS NOT NULL AND cycle_days > ${CYCLE_TYPICAL_MAX}
      ORDER BY cycle_days DESC
      LIMIT 12
    `,
    sql`
      SELECT
        TO_CHAR(h.inv_date::date, 'YYYY-MM') as yearmonth,
        COUNT(*)::numeric as lines
      FROM public.nte_invoice_d d
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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

  const binMap: Record<string, number> = {};
  for (let i = 0; i < histRows.length; i++) {
    binMap[text(histRows[i].label)] = num(histRows[i].n);
  }
  const histogram: { label: string; value: number }[] = [];
  for (let i = 0; i < CYCLE_BIN_ORDER.length; i++) {
    const label = CYCLE_BIN_ORDER[i];
    histogram.push({ label: label, value: binMap[label] || 0 });
  }

  const largest: { orderNum: string; days: number }[] = [];
  for (let i = 0; i < typicalRows.length; i++) {
    largest.push({ orderNum: text(typicalRows[i].order_num, "Unknown"), days: num(typicalRows[i].cycle_days) });
  }
  const outliers: { orderNum: string; days: number }[] = [];
  for (let i = 0; i < outlierRows.length; i++) {
    outliers.push({ orderNum: text(outlierRows[i].order_num, "Unknown"), days: num(outlierRows[i].cycle_days) });
  }

  const typicalAvg = num(kpiRows[0] && kpiRows[0].typical_avg);
  const typicalN = num(kpiRows[0] && kpiRows[0].typical_n);
  const outlierN = num(kpiRows[0] && kpiRows[0].outlier_n);
  const gaugeMax = Math.max(3.3, typicalAvg * 2);

  const lines: { yearmonth: string; lines: number }[] = [];
  for (let i = 0; i < lineMonth.length; i++) {
    lines.push({ yearmonth: text(lineMonth[i].yearmonth), lines: num(lineMonth[i].lines) });
  }

  return {
    catalogs: catalogs,
    ruleNote:
      "Invoices have no original order date. Cycle time is invoice date minus COALESCE(manifest_date, post_date), floored at 0. The gauge uses orders ≤ 30 days so a 1.65-day typical is not dwarfed by multi-year outliers (shown separately). Histogram is invoice count by those day bins.",
    kpis: {
      typicalAvg: typicalAvg,
      typicalN: typicalN,
      outlierN: outlierN,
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
  const startDate = q.startDate;
  const endDate = q.endDate;
  const salesman = q.salesman;
  const branch = q.branch;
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
      WHERE (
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE h.inv_date IS NOT NULL
        AND h.inv_date::date >= (CURRENT_DATE - make_interval(days => ${RECENT_DEMAND_DAYS}))::date
        AND (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
      INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#"
      WHERE (${startDate}::date IS NULL OR h.inv_date::date BETWEEN ${startDate}::date AND ${endDate}::date)
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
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
        WHERE (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
      ) h ON NULLIF(TRIM(h.order_num), '') = NULLIF(TRIM(d."ORDER#"), '')
      WHERE COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0) > 0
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
