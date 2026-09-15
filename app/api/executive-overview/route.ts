// @ts-nocheck
import { NextResponse } from "next/server";
import { getSql, parseYearMonth } from "../../lib/db";
import { executiveWindows } from "../../lib/years";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function num(value: unknown) {
  return Number(value) || 0;
}

function pctChange(curr: number, prev: number) {
  if (!prev) return curr ? 1 : 0;
  return (curr - prev) / Math.abs(prev);
}

function compact(n: number) {
  const abs = Math.abs(n || 0);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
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

function fallbackMike(snap: any) {
  const bits: string[] = [];
  const ytdPct = snap.ytdVsLytdPct;
  if (ytdPct > 0.03) bits.push("Sales are ahead of last year (" + (ytdPct * 100).toFixed(1) + "% vs LYTD).");
  else if (ytdPct < -0.03) bits.push("Sales are behind last year (" + (ytdPct * 100).toFixed(1) + "% vs LYTD).");
  else bits.push("Sales are roughly even with last year.");
  const mtdPct = snap.mtdVsLmtdPct;
  if (mtdPct > 0.03) bits.push("This month is running hotter than last month to date.");
  else if (mtdPct < -0.03) bits.push("This month is slower than last month to date.");
  if (snap.arOverduePct >= 0.2) bits.push("Overdue AR is heavy at " + (snap.arOverduePct * 100).toFixed(0) + "% of open receivables — collections need attention.");
  else if (snap.ar > 0) bits.push("Open AR is " + compact(snap.ar) + ".");
  bits.push("Inventory is " + compact(snap.inventoryValue) + " against AP of " + compact(snap.ap) + ".");
  bits.push("Yesterday billed " + compact(snap.yesterday) + ".");
  return bits.join(" ");
}

async function mikeSays(request: Request, snap: any) {
  const cfg = openaiConfig(request);
  if (!cfg.key) return { text: fallbackMike(snap), source: "rules" };
  const prompt =
    "You are Mike, the MCubed BI analyst for an electrical wholesale distributor. The CEO asked: \"how healthy is my company?\"\n\n" +
    "Use ONLY these numbers. Do not invent others. Write 4-6 short sentences. Start with a one-line verdict (healthy / mixed / strained). Then sales (yesterday, MTD vs LMTD, YTD vs LYTD), then working capital (AR, AP, inventory). Call out the biggest risk and one thing going right. Plain language. No markdown headings.\n\n" +
    JSON.stringify(snap, null, 2);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + cfg.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.3,
        messages: [
          { role: "system", content: "You are Mike. Be direct, numeric, and CEO-brief." },
          { role: "user", content: prompt },
        ],
      }),
    });
    const data = await res.json();
    const text = String((data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "").trim();
    if (!res.ok || !text) return { text: fallbackMike(snap), source: "rules" };
    return { text: text, source: "ai" };
  } catch {
    return { text: fallbackMike(snap), source: "rules" };
  }
}

export async function GET(request: Request) {
  try {
    const sql = getSql();
    const { salesman, branch, year, month } = parseYearMonth(request);
    const w = executiveWindows(year, month);
    const scanStart = [w.yesterday, w.lmtdStart, w.lytdStart].sort()[0];
    const scanEnd = [w.yesterday, w.mtdEnd, w.ytdEnd].sort()[2] || w.ytdEnd;

    const [salesRows, arRows, apRows, invRows] = await Promise.all([
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN h.inv_date::date = ${w.yesterday}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as yesterday,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.mtdStart}::date AND ${w.mtdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as mtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lmtdStart}::date AND ${w.lmtdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lmtd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.lytdStart}::date AND ${w.lytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.mdse_amt), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as lytd,
          COALESCE(SUM(CASE WHEN h.inv_date::date BETWEEN ${w.ytdStart}::date AND ${w.ytdEnd}::date THEN NULLIF(REGEXP_REPLACE(TRIM(h.inv_net_gp_dollar), '[,[:space:]]', '', 'g'), '')::numeric ELSE 0 END), 0) as ytd_gp
        FROM public.nte_invoice_h h
        WHERE h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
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
        LEFT JOIN public.nte_invoice_h h ON NULLIF(TRIM(h.invoice_num), '') = NULLIF(TRIM(ar.invoice_num), '')
        WHERE (${salesman}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), NULLIF(TRIM(ar.slsmn), ''), 'Unknown')) = LOWER(${salesman}))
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
        WHERE (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(ap.branch), ''), 'Unknown') = ${branch})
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
      `,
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

    const forMike = {
      asOf: w.asOf,
      yesterdayDate: w.yesterday,
      yesterday: yesterday,
      mtd: mtd,
      lmtd: lmtd,
      ytd: ytd,
      lytd: lytd,
      mtdVsLmtdPct: Math.round(mtdVsLmtdPct * 1000) / 1000,
      ytdVsLytdPct: Math.round(ytdVsLytdPct * 1000) / 1000,
      ytdGrossProfit: ytdGp,
      ytdGrossMarginPct: ytd ? Math.round((ytdGp / ytd) * 1000) / 10 : null,
      ar: ar,
      arOverdue: arOverdue,
      arOverduePct: Math.round(arOverduePct * 1000) / 1000,
      ap: ap,
      apOverdue: apOverdue,
      inventoryValue: inventoryValue,
      workingCapital: ar + inventoryValue - ap,
      salesman: salesman || "all",
      branch: branch || "all",
    };

    const mike = await mikeSays(request, forMike);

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
      question: "How healthy is my company?",
      mikeSays: mike.text,
      mikeSource: mike.source,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
