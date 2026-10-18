import { NextResponse } from "next/server";
import { getSql } from "../../lib/db";
import { labels, num, parseOpenOrderQuery } from "../../lib/openOrderQuery";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { demoJson } from "../../lib/demo/session";
import { resolveDemoOpenOrderQuery } from "../../lib/demo/resolveIdentityFilter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function parseDate(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const d = new Date(text.slice(0, 10) + "T00:00:00");
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

function quoteStatus(converted: boolean, exp: Date | null, now: Date) {
  if (converted) return "Converted";
  if (exp && exp.getTime() < now.getTime()) return "Expired";
  return "Open";
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const q = await resolveDemoOpenOrderQuery(
      Object.assign({}, parseOpenOrderQuery(request, scoped.salesmanScope), { companyTag: companyTag })
    );
    const startDate = q.startDate;
    const endDate = q.endDate;
    const salesman = q.salesman;
    const branch = q.branch;
    const warehouse = q.warehouse;
    const writer = q.writer;
    const customer = q.customer;
    const shpvia = q.shpvia;
    const expireDays = q.expireDays;
    const expireN = expireDays && expireDays !== "expired" ? parseInt(expireDays, 10) : NaN;

    const [quoteRows, warehouseRows, writerRows, customerRows] = await Promise.all([
      sql`
        SELECT
          NULLIF(TRIM(h.order_num), '') as order_num,
          COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as customer_name,
          COALESCE(NULLIF(TRIM(h.cust_num), ''), 'Unknown') as cust,
          COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') as branch,
          COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as warehouse,
          COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as writer,
          COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown') as shpvia,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_tot), ',', ''), ' ', ''), '')::numeric, 0) as sales,
          COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.gp), ',', ''), ' ', ''), '')::numeric, 0) as gp,
          CASE
            WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
            WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as quote_date,
          CASE
            WHEN NULLIF(TRIM(h.exp_date), '') IS NULL THEN NULL
            WHEN TRIM(h.exp_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.exp_date)::timestamp::date
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.exp_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.exp_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END as exp_date,
          (c.quote_num IS NOT NULL) as converted
        FROM public.nte_quotes_h h
        LEFT JOIN (
          SELECT DISTINCT NULLIF(TRIM(quote_num), '') as quote_num
          FROM public.nte_quotes_converted
          WHERE (${companyTag}::text IS NULL OR TRIM(tenant_id::text) = ${companyTag})
        ) c ON c.quote_num = NULLIF(TRIM(h.order_num), '')
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND (${startDate}::date IS NULL OR (
          CASE
            WHEN NULLIF(TRIM(h.quote_date), '') IS NULL THEN NULL
            WHEN TRIM(h.quote_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h.quote_date)::timestamp::date
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
            WHEN TRIM(h.quote_date) ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h.quote_date) from '^[0-9]{8}'), 'YYYYMMDD')
            ELSE NULL
          END
        ) BETWEEN ${startDate}::date AND ${endDate}::date)
          AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
          AND (${warehouse}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown')) = LOWER(${warehouse}))
          AND (${writer}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown')) = LOWER(${writer}))
          AND (
            ${customer}::text IS NULL
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_num), ''), '')) = LOWER(${customer})
            OR LOWER(COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), 'Unknown')) = LOWER(${customer})
          )
          AND (${shpvia}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.shpvia), ''), 'Unknown')) = LOWER(${shpvia}))
        LIMIT 25000
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.whse), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.writer), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
        LIMIT 200
      `,
      sql`
        SELECT DISTINCT COALESCE(NULLIF(TRIM(h.cust_name), ''), NULLIF(TRIM(h.name), ''), NULLIF(TRIM(h.cust_num), ''), 'Unknown') as label
        FROM public.nte_quotes_h h
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
      ORDER BY label
        LIMIT 400
      `,
    ]);

    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const rows = quoteRows
      .map((r: any) => {
        const exp = parseDate(r.exp_date);
        const quoteDate = parseDate(r.quote_date);
        const converted = Boolean(r.converted);
        const status = quoteStatus(converted, exp, now);
        const daysLeft = exp ? Math.ceil((exp.getTime() - now.getTime()) / 86400000) : null;
        return {
          sales: num(r.sales),
          gp: num(r.gp),
          branch: String(r.branch || "Unknown"),
          status: status,
          quoteDate: quoteDate,
          daysLeft: daysLeft,
          converted: converted,
        };
      })
      .filter((r: any) => {
        if (!expireDays) return true;
        if (expireDays === "expired") return r.status === "Expired";
        if (!Number.isNaN(expireN)) return r.status === "Open" && r.daysLeft != null && r.daysLeft >= 0 && r.daysLeft <= expireN;
        return true;
      });

    const total = rows.length;
    let sales = 0;
    let gp = 0;
    let converted = 0;
    let expired = 0;
    let open = 0;
    const branchMap: Record<string, number> = {};
    const monthMap: Record<string, { quotes: number; converted: number }> = {};

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      sales += row.sales;
      gp += row.gp;
      if (row.status === "Converted") converted += 1;
      else if (row.status === "Expired") expired += 1;
      else open += 1;
      branchMap[row.branch] = (branchMap[row.branch] || 0) + 1;
      if (row.quoteDate) {
        const month =
          row.quoteDate.getFullYear() + "-" + String(row.quoteDate.getMonth() + 1).padStart(2, "0");
        if (!monthMap[month]) monthMap[month] = { quotes: 0, converted: 0 };
        monthMap[month].quotes += 1;
        if (row.converted) monthMap[month].converted += 1;
      }
    }

    const conversion = [
      { label: "Converted", value: converted },
      { label: "Expired", value: expired },
      { label: "Open", value: open },
    ].filter((row) => row.value > 0);

    const branches = Object.keys(branchMap)
      .map((label) => ({ label: label, value: branchMap[label] }))
      .sort((a, b) => b.value - a.value);

    const timeline = Object.keys(monthMap)
      .sort()
      .map((month) => ({
        month: month,
        pct: monthMap[month].quotes ? (monthMap[month].converted / monthMap[month].quotes) * 100 : 0,
        quotes: monthMap[month].quotes,
        converted: monthMap[month].converted,
      }));

    const avgPct =
      timeline.length > 0
        ? timeline.reduce((sum, row) => sum + row.pct, 0) / timeline.length
        : total
          ? (converted / total) * 100
          : 0;

    return demoJson({
      kpis: {
        quoted: sales,
        gp: gp,
        gpPct: sales > 0 ? (gp / sales) * 100 : 0,
        quotes: total,
        fulfilledPct: total ? (converted / total) * 100 : 0,
        expiredPct: total ? (expired / total) * 100 : 0,
        openPct: total ? (open / total) * 100 : 0,
      },
      conversion: conversion,
      branches: branches,
      timeline: timeline,
      avgPct: avgPct,
      warehouses: labels(warehouseRows, "label"),
      writers: labels(writerRows, "label"),
      customers: labels(customerRows, "label"),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
