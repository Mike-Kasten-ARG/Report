// @ts-nocheck
import { percentileRank } from "../../lib/customerScorecard";
import {
  SALESPERSON_SCORE_METRIC_IDS,
  buildSalespersonScore,
  parseSalespersonScoreWeightsFromSearch,
  type SalespersonScoreMetricId,
} from "../../lib/salespersonScorecard";
import { getSql, parseYearMonth } from "../../lib/db";
import { trailingScoreWindows, trendScanBounds, ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../lib/export";
import { demoJson } from "../../lib/demo/session";
import { gpPctFromSums } from "../../lib/askToolShape";
import { resolveScopedTenantTags } from "../../lib/tenantScopeQuery";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type PeerRow = {
  salesman: string;
  name: string;
  code: string;
  sales: number;
  gp: number;
  gpPct: number | null;
  invoices: number;
  ytd: number;
  lytd: number;
  growth: number;
  growthPct: number | null;
  monthSales: number[];
  monthGp: number[];
  monthSalesLy: number[];
  monthInvoices: number[];
};

function num(value: unknown) {
  return Number(value) || 0;
}

function nullNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function minIso(a: string, b: string) {
  return a < b ? a : b;
}

function maxIso(a: string, b: string) {
  return a > b ? a : b;
}

function emptyToNull(value: string | null) {
  const text = (value || "").trim();
  return text && text !== "all" ? text : null;
}

function collect(values: number[]) {
  return values.slice().sort(function (a, b) {
    return a - b;
  });
}

function monthSeries(row: any, prefix: string) {
  const out: number[] = [];
  for (let i = 0; i < 6; i++) out.push(num(row[prefix + i]));
  return out;
}

function sameSalesperson(a: string, b: string) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const tenantTags = resolveScopedTenantTags({ companyTag: companyTag });
    const sql = getSql();
    const { searchParams } = new URL(request.url);
    const { startDate, endDate, salesman, branch, year, month } = parseYearMonth(request, undefined, scoped.salesmanScope);
    const ytd = ytdLytdWindow(year, month);
    const ytdStart = ytd.ytdStart;
    const ytdEnd = ytd.ytdEnd;
    const lytdStart = ytd.lytdStart;
    const lytdEnd = ytd.lytdEnd;
    const windows = trailingScoreWindows(year, month, new Date(), false);
    const trendBounds = trendScanBounds(windows);
    let scanStart = minIso(startDate, lytdStart);
    let scanEnd = maxIso(endDate, ytdEnd);
    scanStart = minIso(scanStart, trendBounds.start);
    scanEnd = maxIso(scanEnd, trendBounds.end);
    const salesperson = emptyToNull(searchParams.get("salesperson")) || emptyToNull(salesman);
    const weights = parseSalespersonScoreWeightsFromSearch(searchParams);
    const w0s = windows[0].start;
    const w0e = windows[0].end;
    const w0ls = windows[0].lyStart;
    const w0le = windows[0].lyEnd;
    const w1s = windows[1].start;
    const w1e = windows[1].end;
    const w1ls = windows[1].lyStart;
    const w1le = windows[1].lyEnd;
    const w2s = windows[2].start;
    const w2e = windows[2].end;
    const w2ls = windows[2].lyStart;
    const w2le = windows[2].lyEnd;
    const w3s = windows[3].start;
    const w3e = windows[3].end;
    const w3ls = windows[3].lyStart;
    const w3le = windows[3].lyEnd;
    const w4s = windows[4].start;
    const w4e = windows[4].end;
    const w4ls = windows[4].lyStart;
    const w4le = windows[4].lyEnd;
    const w5s = windows[5].start;
    const w5e = windows[5].end;
    const w5ls = windows[5].lyStart;
    const w5le = windows[5].lyEnd;

    const invoiceRows = await sql`
      SELECT
        x.salesman,
        x.name,
        x.code,
        x.sales,
        x.gp,
        x.invoices,
        x.ytd,
        x.lytd,
        x.s0, x.g0, x.sly0, x.i0,
        x.s1, x.g1, x.sly1, x.i1,
        x.s2, x.g2, x.sly2, x.i2,
        x.s3, x.g3, x.sly3, x.i3,
        x.s4, x.g4, x.sly4, x.i4,
        x.s5, x.g5, x.sly5, x.i5,
        (x.ytd - x.lytd) as growth,
        CASE WHEN x.lytd > 0 THEN ROUND(((x.ytd - x.lytd) / x.lytd) * 100, 1) ELSE NULL END as growth_pct,
        CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE NULL END as gp_pct
      FROM (
        SELECT
          line.salesman,
          MAX(line.name) as name,
          MAX(line.code) as code,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as sales,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.gp ELSE 0 END), 0) as gp,
          COUNT(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN 1 END) as invoices,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date THEN line.sales ELSE 0 END), 0) as ytd,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date THEN line.sales ELSE 0 END), 0) as lytd,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN line.sales ELSE 0 END), 0) as s0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN line.gp ELSE 0 END), 0) as g0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date THEN line.sales ELSE 0 END), 0) as sly0,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date THEN 1 END) as i0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN line.sales ELSE 0 END), 0) as s1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN line.gp ELSE 0 END), 0) as g1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date THEN line.sales ELSE 0 END), 0) as sly1,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date THEN 1 END) as i1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN line.sales ELSE 0 END), 0) as s2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN line.gp ELSE 0 END), 0) as g2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date THEN line.sales ELSE 0 END), 0) as sly2,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date THEN 1 END) as i2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN line.sales ELSE 0 END), 0) as s3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN line.gp ELSE 0 END), 0) as g3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date THEN line.sales ELSE 0 END), 0) as sly3,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date THEN 1 END) as i3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN line.sales ELSE 0 END), 0) as s4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN line.gp ELSE 0 END), 0) as g4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date THEN line.sales ELSE 0 END), 0) as sly4,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date THEN 1 END) as i4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN line.sales ELSE 0 END), 0) as s5,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN line.gp ELSE 0 END), 0) as g5,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date THEN line.sales ELSE 0 END), 0) as sly5,
          COUNT(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date THEN 1 END) as i5
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as salesman,
            COALESCE(NULLIF(TRIM(h.slmn_name_full), ''), NULLIF(TRIM(h.slsman), ''), 'Unknown') as name,
            COALESCE(NULLIF(TRIM(h.slsman), ''), '') as code,
            h.inv_date::date as inv_date,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.mdse_amt), ',', ''), ' ', ''), '')::numeric, 0) as sales,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(h.inv_net_gp_dollar), ',', ''), ' ', ''), '')::numeric, 0) as gp
          FROM public.nte_invoice_h h
          WHERE 1=1
            AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
            AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
        ) line
        GROUP BY line.salesman
      ) x
      WHERE x.sales > 0 OR x.ytd > 0 OR x.lytd > 0
      ORDER BY x.sales DESC
      LIMIT 2000
    `;

    const peers: Record<string, PeerRow> = {};
    for (let i = 0; i < invoiceRows.length; i++) {
      const row = invoiceRows[i] as any;
      const key = String(row.salesman || "Unknown");
      peers[key] = {
        salesman: key,
        name: String(row.name || key),
        code: String(row.code || ""),
        sales: num(row.sales),
        gp: num(row.gp),
        gpPct: gpPctFromSums(num(row.gp), num(row.sales)),
        invoices: num(row.invoices),
        ytd: num(row.ytd),
        lytd: num(row.lytd),
        growth: num(row.growth),
        growthPct: nullNum(row.growth_pct),
        monthSales: monthSeries(row, "s"),
        monthGp: monthSeries(row, "g"),
        monthSalesLy: monthSeries(row, "sly"),
        monthInvoices: monthSeries(row, "i"),
      };
    }

    const keys = Object.keys(peers);
    const salesVals: number[] = [];
    const gpVals: number[] = [];
    const growthVals: number[] = [];
    const invoiceVals: number[] = [];
    const gpPctVals: number[] = [];

    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      if (row.sales > 0) salesVals.push(row.sales);
      if (row.sales > 0) gpVals.push(row.gp);
      if (row.ytd !== 0 || row.lytd !== 0) growthVals.push(row.growth);
      if (row.invoices > 0) invoiceVals.push(row.invoices);
      if (row.gpPct != null && row.sales >= 1000) gpPctVals.push(row.gpPct);
    }

    const salesSorted = collect(salesVals);
    const gpSorted = collect(gpVals);
    const growthSorted = collect(growthVals);
    const invoiceSorted = collect(invoiceVals);
    const gpPctSorted = collect(gpPctVals);

    function percentilesFor(row: PeerRow): Record<SalespersonScoreMetricId, number | null> {
      return {
        sales: row.sales > 0 && salesSorted.length ? percentileRank(salesSorted, row.sales) : null,
        gp: row.sales > 0 && gpSorted.length ? percentileRank(gpSorted, row.gp) : null,
        growth:
          (row.ytd !== 0 || row.lytd !== 0) && growthSorted.length
            ? percentileRank(growthSorted, row.growth)
            : null,
        invoices: row.invoices > 0 && invoiceSorted.length ? percentileRank(invoiceSorted, row.invoices) : null,
        gpPct: row.gpPct != null && gpPctSorted.length ? percentileRank(gpPctSorted, row.gpPct) : null,
      };
    }

    const peerCounts: Record<SalespersonScoreMetricId, number> = {
      sales: salesSorted.length,
      gp: gpSorted.length,
      growth: growthSorted.length,
      invoices: invoiceSorted.length,
      gpPct: gpPctSorted.length,
    };

    const scored: { salesman: string; name: string; code: string; sales: number; score: number }[] = [];
    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      const built = buildSalespersonScore({
        percentiles: percentilesFor(row),
        weights: weights,
        peers: peerCounts,
        raw: {
          sales: row.sales,
          gp: row.gp,
          growth: row.growthPct != null ? row.growthPct : row.growth,
          invoices: row.invoices,
          gpPct: row.gpPct,
        },
      });
      scored.push({
        salesman: row.salesman,
        name: row.name,
        code: row.code,
        sales: row.sales,
        score: built.score,
      });
    }

    scored.sort(function (a, b) {
      if (b.sales !== a.sales) return b.sales - a.sales;
      return a.name < b.name ? -1 : 1;
    });

    const byScore = scored.slice().sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.sales - a.sales;
    });

    const format = parseExportFormat(request);
    if (format) {
      const exportRows = [];
      for (let i = 0; i < byScore.length; i++) {
        const row = byScore[i];
        const peer = peers[row.salesman];
        exportRows.push({
          rank: i + 1,
          salesman: row.salesman,
          code: row.code,
          score: row.score,
          sales: row.sales,
          gp: peer ? peer.gp : null,
          gpPct: peer ? peer.gpPct : null,
          ytd: peer ? peer.ytd : null,
          lytd: peer ? peer.lytd : null,
          growthPct: peer ? peer.growthPct : null,
          invoices: peer ? peer.invoices : null,
        });
      }
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_SALESPERSON_SCORECARD,
        entityId: "salesperson-scorecard-peers",
        filenameBase: "salesperson-scorecard-peers",
        sheetName: "Salesperson peers",
        columns: [
          { key: "rank", label: "Rank", format: "number" },
          { key: "salesman", label: "Salesperson" },
          { key: "code", label: "Code" },
          { key: "score", label: "Score", format: "number" },
          { key: "sales", label: "Sales $", format: "money" },
          { key: "gp", label: "GP $", format: "money" },
          { key: "gpPct", label: "GP %", format: "number" },
          { key: "ytd", label: "YTD $", format: "money" },
          { key: "lytd", label: "LYTD $", format: "money" },
          { key: "growthPct", label: "Growth %", format: "number" },
          { key: "invoices", label: "Invoices", format: "number" },
        ],
        rows: exportRows,
      });
    }

    let selectedKey = "";
    if (salesperson) {
      for (let i = 0; i < scored.length; i++) {
        if (sameSalesperson(scored[i].salesman, salesperson) || sameSalesperson(scored[i].code, salesperson)) {
          selectedKey = scored[i].salesman;
          break;
        }
      }
    }
    if (!selectedKey || !peers[selectedKey]) {
      selectedKey = scored.length ? scored[0].salesman : "";
    }

    const salespeople = scored.map(function (row) {
      return { salesman: row.salesman, name: row.name, code: row.code };
    });
    const rows = scored.map(function (row, index) {
      const peer = peers[row.salesman];
      const sales = peer ? peer.sales : row.sales;
      const gp = peer ? peer.gp : 0;
      return {
        salesman: row.salesman,
        name: row.name,
        code: row.code,
        score: row.score,
        rank: index + 1,
        sales: sales,
        gp: gp,
        gpPct: gpPctFromSums(gp, sales),
        invoices: peer ? peer.invoices : 0,
        ytd: peer ? peer.ytd : 0,
        lytd: peer ? peer.lytd : 0,
        growth: peer ? peer.growth : 0,
        growthPct: peer ? peer.growthPct : null,
      };
    });
    let periodSales = 0;
    let periodGp = 0;
    let periodInvoices = 0;
    for (let i = 0; i < rows.length; i++) {
      periodSales += num(rows[i].sales);
      periodGp += num(rows[i].gp);
      periodInvoices += num(rows[i].invoices);
    }

    function scoreSelectedMonth(monthIndex: number, row: PeerRow) {
      const salesValsM: number[] = [];
      const gpValsM: number[] = [];
      const growthValsM: number[] = [];
      const invoiceValsM: number[] = [];
      const gpPctValsM: number[] = [];
      for (let i = 0; i < keys.length; i++) {
        const peer = peers[keys[i]];
        const salesM = peer.monthSales[monthIndex] || 0;
        const gpM = peer.monthGp[monthIndex] || 0;
        const salesLyM = peer.monthSalesLy[monthIndex] || 0;
        const invoicesM = peer.monthInvoices[monthIndex] || 0;
        const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
        if (salesM > 0) {
          salesValsM.push(salesM);
          gpValsM.push(gpM);
        }
        if (salesM !== 0 || salesLyM !== 0) growthValsM.push(salesM - salesLyM);
        if (invoicesM > 0) invoiceValsM.push(invoicesM);
        if (gpPctM != null && salesM >= 1000) gpPctValsM.push(gpPctM);
      }
      const salesSortedM = collect(salesValsM);
      const gpSortedM = collect(gpValsM);
      const growthSortedM = collect(growthValsM);
      const invoiceSortedM = collect(invoiceValsM);
      const gpPctSortedM = collect(gpPctValsM);
      const salesM = row.monthSales[monthIndex] || 0;
      const gpM = row.monthGp[monthIndex] || 0;
      const salesLyM = row.monthSalesLy[monthIndex] || 0;
      const invoicesM = row.monthInvoices[monthIndex] || 0;
      const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
      const growthM = salesM - salesLyM;
      return buildSalespersonScore({
        percentiles: {
          sales: salesM > 0 && salesSortedM.length ? percentileRank(salesSortedM, salesM) : null,
          gp: salesM > 0 && gpSortedM.length ? percentileRank(gpSortedM, gpM) : null,
          growth:
            (salesM !== 0 || salesLyM !== 0) && growthSortedM.length
              ? percentileRank(growthSortedM, growthM)
              : null,
          invoices: invoicesM > 0 && invoiceSortedM.length ? percentileRank(invoiceSortedM, invoicesM) : null,
          gpPct: gpPctM != null && gpPctSortedM.length ? percentileRank(gpPctSortedM, gpPctM) : null,
        },
        weights: weights,
        peers: {
          sales: salesSortedM.length,
          gp: gpSortedM.length,
          growth: growthSortedM.length,
          invoices: invoiceSortedM.length,
          gpPct: gpPctSortedM.length,
        },
        raw: {
          sales: salesM,
          gp: gpM,
          growth: growthM,
          invoices: invoicesM,
          gpPct: gpPctM,
        },
      });
    }

    function trendFor(row: PeerRow | null) {
      const trend = [];
      if (!row) return trend;
      for (let i = 0; i < windows.length; i++) {
        const scoredMonth = scoreSelectedMonth(i, row);
        trend.push({
          year: windows[i].year,
          month: windows[i].month,
          label: windows[i].label,
          score: scoredMonth.score,
        });
      }
      return trend;
    }

    const trendSubtitle =
      "Each point is that calendar month vs the same salesperson peers on all five metrics, current slider mix.";
    const momHint = "Last month compares this calendar month to the prior calendar month.";
    const sixHint = "Last 6 months compares this calendar month to the score from 6 months ago.";

    if (!selectedKey || !peers[selectedKey]) {
      return demoJson({
        weights: weights,
        vsLabel: ytd.vsLabel,
        ytdStart: ytdStart,
        ytdEnd: ytdEnd,
        periodStart: ytdStart,
        periodEnd: ytdEnd,
        sales: periodSales,
        gp: periodGp,
        invoices: periodInvoices,
        peers: keys.length,
        salespeople: salespeople,
        rows: rows,
        selected: null,
        mom: { delta: null, priorScore: null, priorLabel: null, hint: momHint },
        six: { delta: null, priorScore: null, priorLabel: null, hint: sixHint },
        trend: [],
        trendSubtitle: trendSubtitle,
      });
    }

    const selectedRow = peers[selectedKey];
    const selectedPct = percentilesFor(selectedRow);
    const built = buildSalespersonScore({
      percentiles: selectedPct,
      weights: weights,
      peers: peerCounts,
      raw: {
        sales: selectedRow.sales,
        gp: selectedRow.gp,
        growth: selectedRow.growthPct != null ? selectedRow.growthPct : selectedRow.growth,
        invoices: selectedRow.invoices,
        gpPct: selectedRow.gpPct,
      },
    });

    let rank = 0;
    for (let i = 0; i < byScore.length; i++) {
      if (byScore[i].salesman === selectedKey) {
        rank = i + 1;
        break;
      }
    }

    const metrics: Record<string, any> = {};
    for (let i = 0; i < SALESPERSON_SCORE_METRIC_IDS.length; i++) {
      const id = SALESPERSON_SCORE_METRIC_IDS[i];
      metrics[id] = built.metrics[id];
    }

    const trend = trendFor(selectedRow);
    const lastPt = trend.length ? trend[trend.length - 1] : null;
    const prior = trend.length >= 2 ? trend[trend.length - 2] : null;
    const sixAgo = trend.length ? trend[0] : null;
    const lastScore = lastPt && lastPt.score != null ? lastPt.score : null;
    const priorScore = prior && prior.score != null ? prior.score : null;
    const sixScore = sixAgo && sixAgo.score != null ? sixAgo.score : null;
    const momDelta =
      lastScore != null && priorScore != null ? Math.round((lastScore - priorScore) * 10) / 10 : null;
    const sixDelta =
      lastScore != null && sixScore != null && trend.length >= 6
        ? Math.round((lastScore - sixScore) * 10) / 10
        : null;

    return demoJson({
      weights: weights,
      vsLabel: ytd.vsLabel,
      ytdStart: ytdStart,
      ytdEnd: ytdEnd,
      periodStart: ytdStart,
      periodEnd: ytdEnd,
      sales: periodSales,
      gp: periodGp,
      invoices: periodInvoices,
      peers: keys.length,
      salespeople: salespeople,
      selected: {
        salesman: selectedRow.salesman,
        name: selectedRow.name,
        code: selectedRow.code,
        score: built.score,
        rank: rank,
        usableWeight: built.usableWeight,
        sales: selectedRow.sales,
        invoices: selectedRow.invoices,
        ytd: selectedRow.ytd,
        lytd: selectedRow.lytd,
        growth: selectedRow.growth,
        growthPct: selectedRow.growthPct,
        gp: selectedRow.gp,
        gpPct: gpPctFromSums(selectedRow.gp, selectedRow.sales),
        metrics: metrics,
      },
      rows: rows,
      mom: {
        delta: momDelta,
        priorScore: priorScore,
        priorLabel: prior ? prior.label : null,
        hint: momHint,
      },
      six: {
        delta: sixDelta,
        priorScore: sixScore,
        priorLabel: sixAgo ? sixAgo.label : null,
        hint: sixHint,
      },
      trend: trend,
      trendSubtitle: trendSubtitle,
    });
  } catch (e: any) {
    return internalErrorResponse(e, "salesperson-scorecard");
  }
}
