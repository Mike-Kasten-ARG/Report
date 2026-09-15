// @ts-nocheck
import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { dashHref } from "../../lib/dashHref";
import {
  buildExecutiveExceptions,
  fallbackMorningBrief,
  isSyncGapZero,
  morningBriefPrompt,
} from "../../lib/executiveExceptions";
import { buildLacking, loadInventoryBundle } from "../../lib/inventoryLib";
import { clampRate, parseOpsQuery } from "../../lib/opsQuery";
import {
  DEFAULT_SALES_SCORE_WEIGHTS,
  parseSalesScoreWeightsFromSearch,
  salesLetterGrade,
  salesScoreFromTotals,
} from "../../lib/salesScorecard";
import { executiveWindows, trailingScoreWindows } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

function num(value: unknown) {
  return Number(value) || 0;
}

function pctChange(curr: number, prev: number) {
  if (!prev) return curr ? 1 : 0;
  return (curr - prev) / Math.abs(prev);
}

function openaiConfig(request: Request) {
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || "";
  const directKey = process.env.OPENAI_API_KEY || process.env.OPENAI_KEY || "";
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || "";
  const key = directKey || gatewayKey || oidc;
  const useGateway = !directKey;
  const base = (
    process.env.OPENAI_BASE_URL ||
    (useGateway ? "https://ai-gateway.vercel.sh/v1" : "https://api.openai.com/v1")
  ).replace(/\/$/, "");
  const model =
    process.env.OPENAI_MODEL || (useGateway ? "openai/gpt-4o-mini" : "gpt-4o-mini");
  return { key: key, url: base + "/chat/completions", model: model };
}

async function mikeSays(request: Request, snap: any, exceptions: any[]) {
  const fallback = fallbackMorningBrief(snap, exceptions);
  const cfg = openaiConfig(request);
  if (!cfg.key) return { text: fallback, source: "rules" };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + cfg.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        messages: [
          { role: "system", content: "You are Mike. Be direct, numeric, and CEO-brief. Max 100 words." },
          { role: "user", content: morningBriefPrompt(snap, exceptions) },
        ],
      }),
    });
    const data = await res.json();
    const text = String(
      (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
    ).trim();
    if (!res.ok || !text) return { text: fallback, source: "rules" };
    return { text: text, source: "ai" };
  } catch {
    return { text: fallback, source: "rules" };
  }
}

async function loadFillRate(request: Request, companyTag: string | null) {
  const sql = getSql();
  const q = Object.assign({}, parseOpsQuery(request), { companyTag: companyTag });
  const salesman = q.salesman;
  const branch = q.branch;
  const kpiStart = q.kpiStart;
  const kpiEnd = q.kpiEnd;
  const rows = await sql`
    SELECT
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."QTY.SHP"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as shp,
      COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(d."ORIG.ORD.QTY"), '[,[:space:]]', '', 'g'), '')::numeric, 0) ELSE 0 END), 0) as ord
    FROM public.nte_invoice_d d
    INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
    WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(d.tenant_id::text) = ${companyTag})
        AND h.inv_date IS NOT NULL
      AND h.inv_date::date BETWEEN ${kpiStart}::date AND ${kpiEnd}::date
      AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
      AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
  `;
  return clampRate(num(rows[0] && rows[0].shp), num(rows[0] && rows[0].ord));
}

async function loadExpiringQuotes(salesman: string | null, branch: string | null, companyTag: string | null) {
  const sql = getSql();
  const rows = await sql`
    SELECT
      COUNT(*)::numeric as quotes,
      COALESCE(SUM(mdse), 0) as dollars
    FROM (
      SELECT
        COALESCE(NULLIF(REGEXP_REPLACE(TRIM(h.mdse_tot), '[,[:space:]]', '', 'g'), '')::numeric, 0) as mdse,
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
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
    ) x
    WHERE converted = false
      AND exp_date IS NOT NULL
      AND exp_date >= CURRENT_DATE
      AND exp_date <= (CURRENT_DATE + 14)
  `;
  return {
    count: num(rows[0] && rows[0].quotes),
    dollars: num(rows[0] && rows[0].dollars),
  };
}

async function loadShorts(companyTag: string | null) {
  const bundle = await loadInventoryBundle(companyTag);
  const built = buildLacking(bundle, {
    products: [],
    ranks: [],
    warehouses: [],
    lines: [],
    vendors: [],
    demand: null,
    valueAnalysis: null,
  });
  return {
    shortValue: num(built && built.kpis && built.kpis.shortValue),
    atRiskSkus: num(built && built.kpis && built.kpis.atRiskSkus),
  };
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const sql = getSql();
    const { salesman, branch, year, month } = parseYearMonth(request);
    const w = executiveWindows(year, month);
    const monthWindows = trailingScoreWindows(year, month, new Date(), false);
    const thisW = monthWindows[monthWindows.length - 1];
    const priorW = monthWindows[monthWindows.length - 2];
    const thisStart = thisW.start;
    const thisEnd = thisW.end;
    const thisLyStart = thisW.lyStart;
    const thisLyEnd = thisW.lyEnd;
    const priorStart = priorW.start;
    const priorEnd = priorW.end;
    const priorLyStart = priorW.lyStart;
    const priorLyEnd = priorW.lyEnd;
    const scanDates = [
      w.yesterday,
      w.lmtdStart,
      w.lytdStart,
      thisLyStart,
      priorStart,
      priorLyStart,
    ].sort();
    const scanStart = scanDates[0];
    const scanEnd = w.ytdEnd;
    const filters = {
      year: year,
      month: month,
      salesman: salesman,
      branch: branch,
    };
    const hrefs = {
      salesScorecard: dashHref("/executive-scorecards/sales", filters),
      invoiceOverview: dashHref("/invoice-dash/overview", filters),
      arOpen: dashHref("/ar-ap-dash/open", filters),
      apOpen: dashHref("/ar-ap-dash/ap-open", filters),
      inventoryValue: dashHref("/inventory-dash/value", filters),
      inventoryShorts: dashHref("/inventory-dash/shorts", filters),
      opsOverview: dashHref("/operations-dash/overview", filters),
      quotesExpiring: dashHref("/open-order-dash/quotes", filters, { expireDays: "14" }),
    };
    const weights = parseSalesScoreWeightsFromSearch(new URL(request.url).searchParams);

    const [salesRows, arRows, apRows, invRows, fillRate, quotes, shorts] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date = ${w.yesterday}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as yesterday,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.mtdStart}::date AND ${w.mtdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as mtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lmtdStart}::date AND ${w.lmtdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lmtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd_gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lytd_gp,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN 1 END)::numeric as ytd_invoices,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN 1 END)::numeric as lytd_invoices,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as ytd_customers,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as lytd_customers,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${thisStart}::date AND ${thisEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_sales,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${thisLyStart}::date AND ${thisLyEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_sales_ly,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${thisStart}::date AND ${thisEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${thisLyStart}::date AND ${thisLyEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m0_gp_ly,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${thisStart}::date AND ${thisEnd}::date THEN 1 END)::numeric as m0_invoices,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${thisLyStart}::date AND ${thisLyEnd}::date THEN 1 END)::numeric as m0_invoices_ly,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${thisStart}::date AND ${thisEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${thisLyStart}::date AND ${thisLyEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as m0_customers_ly,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_sales,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorLyStart}::date AND ${priorLyEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_sales_ly,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_gp,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${priorLyStart}::date AND ${priorLyEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as m1_gp_ly,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN 1 END)::numeric as m1_invoices,
          COUNT(CASE WHEN h.inv_date::date BETWEEN ${priorLyStart}::date AND ${priorLyEnd}::date THEN 1 END)::numeric as m1_invoices_ly,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${priorStart}::date AND ${priorEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers,
          COUNT(DISTINCT CASE WHEN h.inv_date::date BETWEEN ${priorLyStart}::date AND ${priorLyEnd}::date THEN NULLIF(TRIM(h.cust_num), '') END)::numeric as m1_customers_ly
        FROM public.nte_invoice_h h
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
          AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      `,
      sql`
        SELECT
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as ar,
          COALESCE(SUM(CASE
            WHEN NULLIF(TRIM(ar.due_date), '') IS NOT NULL
              AND (
                CASE
                  WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ar.due_date)::timestamp::date
                  WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                  WHEN TRIM(ar.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ar.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                  ELSE NULL
                END
              ) < CURRENT_DATE
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ar.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as ar_overdue
        FROM public.nte_accounting_open_ar ar
        LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '') AND (${companyTag}::text IS NULL OR TRIM(h.tenant_id::text) = ${companyTag})
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(ar.tenant_id::text) = ${companyTag})
        AND (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown')) = LOWER(${salesman}))
          AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ar.branch), ''), NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
      `,
      sql`
        SELECT
          COALESCE(SUM(COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)), 0) as ap,
          COALESCE(SUM(CASE
            WHEN NULLIF(TRIM(ap.due_date), '') IS NOT NULL
              AND (
                CASE
                  WHEN TRIM(ap.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(ap.due_date)::timestamp::date
                  WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
                  WHEN TRIM(ap.due_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(ap.due_date) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
                  ELSE NULL
                END
              ) < CURRENT_DATE
            THEN COALESCE(NULLIF(REGEXP_REPLACE(TRIM(ap.balance), '[,[:space:]]', '', 'g'), '')::numeric, 0)
            ELSE 0
          END), 0) as ap_overdue
        FROM public.nte_accounting_open_ap ap
        WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(ap.tenant_id::text) = ${companyTag})
        AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') = ${branch})
      `,
      sql`
        SELECT COALESCE(SUM(
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."01_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."02_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."03_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."04_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."05_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."06_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."07_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0) +
          COALESCE(NULLIF(REGEXP_REPLACE(TRIM(v."08_stock_value"), '[,[:space:]]', '', 'g'), '')::numeric, 0)
        ), 0) as inv_value
        FROM public.nte_inventory_value v
      
      WHERE 1=1
        AND (${companyTag}::text IS NULL OR TRIM(v.tenant_id::text) = ${companyTag})`,
      loadFillRate(request, companyTag).catch(function () {
        return null;
      }),
      loadExpiringQuotes(salesman, branch, companyTag).catch(function () {
        return { count: 0, dollars: 0 };
      }),
      loadShorts(companyTag).catch(function () {
        return { shortValue: 0, atRiskSkus: 0 };
      }),
    ]);

    const sales = salesRows[0] || {};
    const yesterday = num(sales.yesterday);
    const mtd = num(sales.mtd);
    const lmtd = num(sales.lmtd);
    const ytd = num(sales.ytd);
    const lytd = num(sales.lytd);
    const ytdGp = num(sales.ytd_gp);
    const ar = num(arRows[0] && arRows[0].ar);
    const arOverdue = num(arRows[0] && arRows[0].ar_overdue);
    const ap = num(apRows[0] && apRows[0].ap);
    const apOverdue = num(apRows[0] && apRows[0].ap_overdue);
    const inventoryValue = num(invRows[0] && invRows[0].inv_value);
    const mtdVsLmtdPct = pctChange(mtd, lmtd);
    const ytdVsLytdPct = pctChange(ytd, lytd);
    const arOverduePct = ar ? arOverdue / ar : 0;
    const mix = weights.sales + weights.gp + weights.gpPct + weights.customers + weights.avgInvoice === 100
      ? weights
      : DEFAULT_SALES_SCORE_WEIGHTS;

    const ytdScored = salesScoreFromTotals(
      {
        sales: ytd,
        salesLy: lytd,
        gp: ytdGp,
        gpLy: num(sales.lytd_gp),
        invoices: num(sales.ytd_invoices),
        invoicesLy: num(sales.lytd_invoices),
        customers: num(sales.ytd_customers),
        customersLy: num(sales.lytd_customers),
      },
      mix
    );
    const grade = salesLetterGrade(ytdScored.score);
    const thisScored = salesScoreFromTotals(
      {
        sales: num(sales.m0_sales),
        salesLy: num(sales.m0_sales_ly),
        gp: num(sales.m0_gp),
        gpLy: num(sales.m0_gp_ly),
        invoices: num(sales.m0_invoices),
        invoicesLy: num(sales.m0_invoices_ly),
        customers: num(sales.m0_customers),
        customersLy: num(sales.m0_customers_ly),
      },
      mix
    );
    const priorScored = salesScoreFromTotals(
      {
        sales: num(sales.m1_sales),
        salesLy: num(sales.m1_sales_ly),
        gp: num(sales.m1_gp),
        gpLy: num(sales.m1_gp_ly),
        invoices: num(sales.m1_invoices),
        invoicesLy: num(sales.m1_invoices_ly),
        customers: num(sales.m1_customers),
        customersLy: num(sales.m1_customers_ly),
      },
      mix
    );
    const syncGapYesterday = isSyncGapZero(yesterday, ytd);
    const syncGapMonth = isSyncGapZero(num(sales.m0_sales), ytd);
    const momDelta =
      !syncGapMonth && thisScored.score != null && priorScored.score != null
        ? Math.round((thisScored.score - priorScored.score) * 10) / 10
        : null;

    const snap = {
      asOf: w.asOf,
      gradeLetter: grade.letter,
      gradeScore: ytdScored.score,
      gradeLabel: grade.label,
      momDelta: momDelta,
      ytd: ytd,
      lytd: lytd,
      ytdVsLytdPct: Math.round(ytdVsLytdPct * 1000) / 1000,
      ar: ar,
      arOverdue: arOverdue,
      arOverduePct: Math.round(arOverduePct * 1000) / 1000,
      ap: ap,
      inventoryValue: inventoryValue,
      workingCapital: ar + inventoryValue - ap,
      fillRate: fillRate,
      shortValue: shorts.shortValue,
      atRiskSkus: shorts.atRiskSkus,
      expiringQuotes: quotes.count,
      expiringQuoteDollars: quotes.dollars,
      syncGapYesterday: syncGapYesterday,
      syncGapMonth: syncGapMonth,
      hrefs: hrefs,
    };
    const skipNarrative = new URL(request.url).searchParams.get("skipNarrative") === "1";
    const exceptions = buildExecutiveExceptions(snap);
    const mike = skipNarrative ? { text: "", source: "skipped" } : await mikeSays(request, snap, exceptions);

    return NextResponse.json({
      windows: w,
      ar: ar,
      arOverdue: arOverdue,
      arOverduePct: arOverduePct,
      ap: ap,
      apOverdue: apOverdue,
      inventoryValue: inventoryValue,
      workingCapital: ar + inventoryValue - ap,
      yesterday: yesterday,
      mtd: mtd,
      lmtd: lmtd,
      ytd: ytd,
      lytd: lytd,
      ytdGp: ytdGp,
      mtdVsLmtdPct: mtdVsLmtdPct,
      ytdVsLytdPct: ytdVsLytdPct,
      gradeLetter: grade.letter,
      gradeScore: ytdScored.score,
      gradeLabel: grade.label,
      momDelta: momDelta,
      fillRate: fillRate,
      shortValue: shorts.shortValue,
      atRiskSkus: shorts.atRiskSkus,
      expiringQuotes: quotes.count,
      expiringQuoteDollars: quotes.dollars,
      syncGapYesterday: syncGapYesterday,
      syncGapMonth: syncGapMonth,
      hrefs: hrefs,
      exceptions: exceptions,
      question: "How healthy is my company?",
      mikeSays: mike.text,
      mikeSource: mike.source,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
