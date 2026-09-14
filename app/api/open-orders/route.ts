import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { labels, num, parseOpenOrderQuery } from "../../lib/openOrderQuery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function ageBucket(days: number | null) {
  if (days == null || Number.isNaN(days)) return "Unknown";
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  if (days <= 150) return "91-150";
  return "150+";
}

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const q = parseOpenOrderQuery(request);
    const startDate = q.startDate;
    const endDate = q.endDate;
    const salesman = q.salesman;
    const branch = q.branch;
    const warehouse = q.warehouse;
    const writer = q.writer;
    const customer = q.customer;
    const shpvia = q.shpvia;
    const state = q.state;
    const statusFilter = q.status;
    const ageFilter = q.age;

    const [orderRows, warehouseRows, writerRows, customerRows, shipviaRows] = await Promise.all([
      sql`
        SELECT
          NULLIF(TRIM(h.order_num), '') as order_num,
          COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer_name,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
          COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as warehouse,
          COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
          COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as shpvia,
          COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
          COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown') as state,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_tot), '[,[:space:]]', '', 'g'), '')::numeric, 0) as sales,
          COALESCE(
            NULLIF(REGEXP_REPLACE(TRIM(h.open_amt), '[,[:space:]]', '', 'g'), '')::numeric,
            NULLIF(REGEXP_REPLACE(TRIM(h.ord_val), '[,[:space:]]', '', 'g'), '')::numeric,
            0
          ) as order_amt,
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric, 0) as gp,
          COALESCE(bo.bo_qty, 0) as bo_qty,
          CASE
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{4}-\d{2}-\d{2}' THEN TRIM(h.date)::date
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN to_date(TRIM(h.date), 'MM/DD/YYYY')
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{1,2}/\d{1,2}/\d{2}$' THEN to_date(TRIM(h.date), 'MM/DD/YY')
            ELSE NULL
          END as ord_date
        FROM public.nte_so_h h
        LEFT JOIN (
          SELECT
            NULLIF(TRIM(d."ORDER#"), '') as order_num,
            COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.BO"), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as bo_qty
          FROM public.nte_so_d d
          GROUP BY 1
        ) bo ON bo.order_num = NULLIF(TRIM(h.order_num), '')
        WHERE (${startDate}::date IS NULL OR (
          CASE
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{4}-\d{2}-\d{2}' THEN TRIM(h.date)::date
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN to_date(TRIM(h.date), 'MM/DD/YYYY')
            WHEN TRIM(COALESCE(h.date, '')) ~ '^\d{1,2}/\d{1,2}/\d{2}$' THEN to_date(TRIM(h.date), 'MM/DD/YY')
            ELSE NULL
          END
        ) BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${warehouse}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse}))
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
          )
          AND (${shpvia}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia}))
          AND (${state}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shipto_state), ''), 'Unknown')) = LOWER(${state}))
        LIMIT 20000
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as label
        FROM public.nte_so_h h
        ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
        FROM public.nte_so_h h
        ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cname), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
        FROM public.nte_so_h h
        ORDER BY label
        LIMIT 400
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as label
        FROM public.nte_so_h h
        ORDER BY label
        LIMIT 200
      `,
    ]);

    const rows = orderRows
      .map((r: any) => {
        const days = r.ord_date ? Math.floor((Date.now() - new Date(r.ord_date).getTime()) / 86400000) : null;
        const status = num(r.bo_qty) > 0 ? "Back Order" : "Shippable";
        return {
          orderNum: String(r.order_num || ""),
          customer: String(r.customer_name || "Unknown"),
          cust: String(r.cust || "Unknown"),
          branch: String(r.branch || "Unknown"),
          warehouse: String(r.warehouse || "Unknown"),
          writer: String(r.writer || "Unknown"),
          shpvia: String(r.shpvia || "Unknown"),
          salesman: String(r.salesman || "Unknown"),
          state: String(r.state || "Unknown"),
          sales: num(r.sales),
          orderAmt: num(r.order_amt),
          gp: num(r.gp),
          status: status,
          age: ageBucket(days),
          ageDays: days,
        };
      })
      .filter((r: any) => {
        if (statusFilter && r.status !== statusFilter) return false;
        if (ageFilter && r.age !== ageFilter) return false;
        return true;
      });

    const kpis = {
      orders: rows.length,
      sales: 0,
      orderAmt: 0,
      gp: 0,
    };
    const statusMap: Record<string, number> = {};
    const branchMap: Record<string, number> = {};
    const ageMap: Record<string, number> = { "0-30": 0, "31-60": 0, "61-90": 0, "91-150": 0, "150+": 0, Unknown: 0 };
    const stateMap: Record<string, { total: number; count: number }> = {};

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      kpis.sales += row.sales;
      kpis.orderAmt += row.orderAmt;
      kpis.gp += row.gp;
      statusMap[row.status] = (statusMap[row.status] || 0) + 1;
      branchMap[row.branch] = (branchMap[row.branch] || 0) + 1;
      ageMap[row.age] = (ageMap[row.age] || 0) + 1;
      if (!stateMap[row.state]) stateMap[row.state] = { total: 0, count: 0 };
      stateMap[row.state].total += row.orderAmt || row.sales;
      stateMap[row.state].count += 1;
    }

    const status = Object.keys(statusMap).map((label) => ({ label: label, value: statusMap[label] }));
    const branches = Object.keys(branchMap)
      .map((label) => ({ label: label, value: branchMap[label] }))
      .sort((a, b) => b.value - a.value);
    const aging = ["0-30", "31-60", "61-90", "91-150", "150+", "Unknown"]
      .map((label) => ({ label: label + " Days", value: ageMap[label] || 0 }))
      .filter((row) => row.value > 0);
    const map = Object.keys(stateMap).map((stateName) => ({
      state: stateName,
      total: stateMap[stateName].total,
      count: stateMap[stateName].count,
      avg: stateMap[stateName].count ? stateMap[stateName].total / stateMap[stateName].count : 0,
    }));

    return NextResponse.json({
      kpis: kpis,
      status: status,
      branches: branches,
      aging: aging,
      map: map,
      warehouses: labels(warehouseRows, "label"),
      writers: labels(writerRows, "label"),
      customers: labels(customerRows, "label"),
      shipvias: labels(shipviaRows, "label"),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
