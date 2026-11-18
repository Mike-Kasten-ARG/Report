// @ts-nocheck
import { percentileRank } from "../../lib/customerScorecard";
import {
  VENDOR_SCORE_METRIC_IDS,
  buildVendorScore,
  parseVendorScoreWeightsFromSearch,
  type VendorScoreMetricId,
} from "../../lib/vendorScorecard";
import { getSql, parseYearMonth } from "../../lib/db";
import { trailingScoreWindows, trendScanBounds, ytdLytdWindow } from "../../lib/years";
import { requireApiTenant } from "../../lib/auth/sessionTenant";
import { AUDIT_ACTIONS } from "../../lib/audit";
import { parseExportFormat, respondTableExport } from "../../lib/export";
import { demoJson } from "../../lib/demo/session";
import { resolveDemoVendorFilter } from "../../lib/demo/resolveIdentityFilter";
import { resolveScopedTenantTags } from "../../lib/tenantScopeQuery";
import { internalErrorResponse } from "../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type PeerRow = {
  vendor: string;
  name: string;
  sales: number;
  gp: number;
  gpPct: number | null;
  lines: number;
  ytd: number;
  lytd: number;
  ytdGp: number;
  lytdGp: number;
  growth: number;
  growthPct: number | null;
  fillPct: number | null;
  origQty: number;
  returnPct: number | null;
  returnHealth: number | null;
  monthSales: number[];
  monthGp: number[];
  monthSalesLy: number[];
  monthGpLy: number[];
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
    const vendor = await resolveDemoVendorFilter(emptyToNull(searchParams.get("vendor")), companyTag);
    const singleOnly = searchParams.get("single") === "1";
    const vendorMatch = singleOnly ? vendor : null;
    const weights = parseVendorScoreWeightsFromSearch(searchParams);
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
        x.vendor,
        x.name,
        x.sales,
        x.gp,
        x.lines,
        x.ytd,
        x.lytd,
        x.ytd_gp,
        x.lytd_gp,
        x.orig_qty,
        x.bo_qty,
        x.return_sales,
        x.s0, x.g0, x.sly0, x.gly0,
        x.s1, x.g1, x.sly1, x.gly1,
        x.s2, x.g2, x.sly2, x.gly2,
        x.s3, x.g3, x.sly3, x.gly3,
        x.s4, x.g4, x.sly4, x.gly4,
        x.s5, x.g5, x.sly5, x.gly5,
        (x.ytd - x.lytd) as growth,
        CASE WHEN x.lytd > 0 THEN ROUND(((x.ytd - x.lytd) / x.lytd) * 100, 1) ELSE NULL END as growth_pct,
        CASE WHEN x.sales > 0 THEN ROUND((x.gp / x.sales) * 100, 1) ELSE NULL END as gp_pct,
        CASE
          WHEN x.orig_qty > 0 THEN ROUND((1 - LEAST(x.bo_qty, x.orig_qty) / x.orig_qty) * 100, 1)
          ELSE NULL
        END as fill_pct,
        CASE WHEN x.sales > 0 THEN ROUND((x.return_sales / x.sales) * 100, 1) ELSE NULL END as return_pct
      FROM (
        SELECT
          line.vendor,
          MAX(line.name) as name,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sales,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gp,
          COUNT(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date AND line.qty > 0 THEN 1 END) as lines,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as ytd,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as lytd,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${ytdStart}::date AND ${ytdEnd}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as ytd_gp,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${lytdStart}::date AND ${lytdEnd}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as lytd_gp,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date THEN line.orig ELSE 0 END), 0) as orig_qty,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date THEN line.bo ELSE 0 END), 0) as bo_qty,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${startDate}::date AND ${endDate}::date AND line.qty < 0 THEN ABS(line.ext) ELSE 0 END), 0) as return_sales,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0s}::date AND ${w0e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w0ls}::date AND ${w0le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly0,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1s}::date AND ${w1e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w1ls}::date AND ${w1le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly1,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2s}::date AND ${w2e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w2ls}::date AND ${w2le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly2,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3s}::date AND ${w3e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w3ls}::date AND ${w3le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly3,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4s}::date AND ${w4e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w4ls}::date AND ${w4le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly4,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as s5,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5s}::date AND ${w5e}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as g5,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date AND line.qty > 0 THEN line.ext ELSE 0 END), 0) as sly5,
          COALESCE(SUM(CASE WHEN line.inv_date BETWEEN ${w5ls}::date AND ${w5le}::date AND line.qty > 0 THEN line.gp ELSE 0 END), 0) as gly5
        FROM (
          SELECT
            COALESCE(NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), NULLIF(TRIM(d."MAIN.VNAME"), ''), 'Unknown') as vendor,
            COALESCE(NULLIF(TRIM(d."MAIN.VNAME"), ''), NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), 'Unknown') as name,
            h.inv_date::date as inv_date,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.SHP"), ',', ''), ' ', ''), '')::numeric, 0) as qty,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.EXT"), ',', ''), ' ', ''), '')::numeric, 0) as ext,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."LINE.NET.GP$"), ',', ''), ' ', ''), '')::numeric, 0) as gp,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."ORIG.ORD.QTY"), ',', ''), ' ', ''), '')::numeric, 0) as orig,
            COALESCE(NULLIF(REPLACE(REPLACE(TRIM(d."QTY.BO"), ',', ''), ' ', ''), '')::numeric, 0) as bo
          FROM public.nte_invoice_d d
          INNER JOIN public.nte_invoice_h h ON h.invoice_num = d."INVOICE#" AND TRIM(h.tenant_id::text) = ANY(${tenantTags}::text[])
          WHERE 1=1
          AND TRIM(d."PROD") IS DISTINCT FROM 'SP'
        AND TRIM(d.tenant_id::text) = ANY(${tenantTags}::text[])
        AND h.inv_date IS NOT NULL
            AND h.inv_date::date BETWEEN ${scanStart}::date AND ${scanEnd}::date
            AND (${salesman}::text IS NULL OR LOWER(NULLIF(TRIM(h.slsman), '')) IN (SELECT LOWER(TRIM(x)) FROM unnest(string_to_array(${salesman}::text, ',')) AS x))
            AND (${branch}::text IS NULL OR COALESCE(NULLIF(TRIM(h.branch), ''), 'Unknown') = ${branch})
            AND (${vendorMatch}::text IS NULL OR LOWER(COALESCE(NULLIF(TRIM(d."PRIMARY.VENDOR"), ''), NULLIF(TRIM(d."MAIN.VNAME"), ''), 'Unknown')) = LOWER(${vendorMatch}))
        ) line
        GROUP BY line.vendor
      ) x
      WHERE x.sales > 0 OR x.ytd > 0 OR x.lytd > 0
      ORDER BY x.sales DESC
      LIMIT 8000
    `;

    const peers: Record<string, PeerRow> = {};
    for (let i = 0; i < invoiceRows.length; i++) {
      const row = invoiceRows[i] as any;
      const key = String(row.vendor || "Unknown");
      const returnPct = nullNum(row.return_pct);
      const returnHealth =
        returnPct == null ? null : Math.max(0, Math.min(100, Math.round((100 - returnPct) * 10) / 10));
      peers[key] = {
        vendor: key,
        name: String(row.name || key),
        sales: num(row.sales),
        gp: num(row.gp),
        gpPct: nullNum(row.gp_pct),
        lines: num(row.lines),
    ytd: num(row.ytd),
    lytd: num(row.lytd),
    ytdGp: num(row.ytd_gp),
    lytdGp: num(row.lytd_gp),
        growth: num(row.growth),
        growthPct: nullNum(row.growth_pct),
        fillPct: nullNum(row.fill_pct),
        origQty: num(row.orig_qty),
        returnPct: returnPct,
        returnHealth: returnHealth,
        monthSales: monthSeries(row, "s"),
        monthGp: monthSeries(row, "g"),
        monthSalesLy: monthSeries(row, "sly"),
        monthGpLy: monthSeries(row, "gly"),
      };
    }

    const keys = Object.keys(peers);
    const salesVals: number[] = [];
    const gpVals: number[] = [];
    const growthVals: number[] = [];
    const fillVals: number[] = [];
    const returnVals: number[] = [];

    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      if (row.sales > 0) salesVals.push(row.sales);
      if (row.gpPct != null && row.sales >= 1000) gpVals.push(row.gpPct);
      if (row.ytd !== 0 || row.lytd !== 0) growthVals.push(row.growth);
      if (row.fillPct != null && row.origQty >= 20) fillVals.push(row.fillPct);
      if (row.returnHealth != null && row.sales >= 1000) returnVals.push(row.returnHealth);
    }

    const salesSorted = collect(salesVals);
    const gpSorted = collect(gpVals);
    const growthSorted = collect(growthVals);
    const fillSorted = collect(fillVals);
    const returnSorted = collect(returnVals);

    function percentilesFor(row: PeerRow): Record<VendorScoreMetricId, number | null> {
      return {
        sales: row.sales > 0 && salesSorted.length ? percentileRank(salesSorted, row.sales) : null,
        gpPct: row.gpPct != null && gpSorted.length ? percentileRank(gpSorted, row.gpPct) : null,
        growth: (row.ytd !== 0 || row.lytd !== 0) && growthSorted.length ? percentileRank(growthSorted, row.growth) : null,
        fill: row.fillPct != null && fillSorted.length ? percentileRank(fillSorted, row.fillPct) : null,
        returns: row.returnHealth != null && returnSorted.length ? percentileRank(returnSorted, row.returnHealth) : null,
      };
    }

    const peerCounts: Record<VendorScoreMetricId, number> = {
      sales: salesSorted.length,
      gpPct: gpSorted.length,
      growth: growthSorted.length,
      fill: fillSorted.length,
      returns: returnSorted.length,
    };

    const scored: { vendor: string; name: string; sales: number; score: number }[] = [];
    for (let i = 0; i < keys.length; i++) {
      const row = peers[keys[i]];
      const built = buildVendorScore({
        percentiles: percentilesFor(row),
        weights: weights,
        peers: peerCounts,
        raw: {
          sales: row.sales,
          gpPct: row.gpPct,
          growth: row.growthPct != null ? row.growthPct : row.growth,
          fill: row.fillPct,
          returns: row.returnPct,
        },
      });
      scored.push({ vendor: row.vendor, name: row.name, sales: row.sales, score: built.score });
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
        const peer = peers[row.vendor];
        exportRows.push({
          rank: i + 1,
          vendor: row.vendor,
          name: row.name,
          score: row.score,
          sales: row.sales,
          gp: peer ? peer.gp : null,
          gpPct: peer ? peer.gpPct : null,
          ytd: peer ? peer.ytd : null,
          lytd: peer ? peer.lytd : null,
          growthPct: peer ? peer.growthPct : null,
          fillPct: peer ? peer.fillPct : null,
          returnPct: peer ? peer.returnPct : null,
          lines: peer ? peer.lines : null,
        });
      }
      return respondTableExport({
        request: request,
        tenant: scoped.tenant,
        format: format,
        action: AUDIT_ACTIONS.EXPORT_VENDOR_SCORECARD,
        entityId: "vendor-scorecard-peers",
        filenameBase: "vendor-scorecard-peers",
        sheetName: "Vendor peers",
        columns: [
          { key: "rank", label: "Rank", format: "number" },
          { key: "vendor", label: "Vendor" },
          { key: "name", label: "Name" },
          { key: "score", label: "Score", format: "number" },
          { key: "sales", label: "Sales $", format: "money" },
          { key: "gp", label: "GP $", format: "money" },
          { key: "gpPct", label: "GP %", format: "number" },
          { key: "ytd", label: "YTD $", format: "money" },
          { key: "lytd", label: "LYTD $", format: "money" },
          { key: "growthPct", label: "Growth %", format: "number" },
          { key: "fillPct", label: "Fill %", format: "number" },
          { key: "returnPct", label: "Return %", format: "number" },
          { key: "lines", label: "Lines", format: "number" },
        ],
        rows: exportRows,
      });
    }

    let selectedKey = vendor;
    if (!selectedKey || !peers[selectedKey]) {
      selectedKey = scored.length ? scored[0].vendor : null;
    }

    const vendors = scored.map(function (row) {
      return { vendor: row.vendor, name: row.name };
    });

    function scoreSelectedMonth(monthIndex: number, row: PeerRow) {
      const salesValsM: number[] = [];
      const gpValsM: number[] = [];
      const growthValsM: number[] = [];
      for (let i = 0; i < keys.length; i++) {
        const peer = peers[keys[i]];
        const salesM = peer.monthSales[monthIndex] || 0;
        const gpM = peer.monthGp[monthIndex] || 0;
        const salesLyM = peer.monthSalesLy[monthIndex] || 0;
        const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
        if (salesM > 0) salesValsM.push(salesM);
        if (gpPctM != null && salesM >= 1000) gpValsM.push(gpPctM);
        if (salesM !== 0 || salesLyM !== 0) growthValsM.push(salesM - salesLyM);
      }
      const salesSortedM = collect(salesValsM);
      const gpSortedM = collect(gpValsM);
      const growthSortedM = collect(growthValsM);
      const salesM = row.monthSales[monthIndex] || 0;
      const gpM = row.monthGp[monthIndex] || 0;
      const salesLyM = row.monthSalesLy[monthIndex] || 0;
      const gpPctM = salesM > 0 ? Math.round((gpM / salesM) * 1000) / 10 : null;
      const growthM = salesM - salesLyM;
      const currentPct = percentilesFor(row);
      return buildVendorScore({
        percentiles: {
          sales: salesM > 0 && salesSortedM.length ? percentileRank(salesSortedM, salesM) : null,
          gpPct: gpPctM != null && gpSortedM.length ? percentileRank(gpSortedM, gpPctM) : null,
          growth:
            (salesM !== 0 || salesLyM !== 0) && growthSortedM.length
              ? percentileRank(growthSortedM, growthM)
              : null,
          fill: currentPct.fill,
          returns: currentPct.returns,
        },
        weights: weights,
        peers: {
          sales: salesSortedM.length,
          gpPct: gpSortedM.length,
          growth: growthSortedM.length,
          fill: peerCounts.fill,
          returns: peerCounts.returns,
        },
        raw: {
          sales: salesM,
          gpPct: gpPctM,
          growth: growthM,
          fill: row.fillPct,
          returns: row.returnPct,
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
      "Each point is that calendar month vs the same peers on sales, GP%, and growth; fill and returns stay this period's values, current slider mix.";
    const momHint = "Last month compares this calendar month to the prior calendar month.";
    const sixHint = "Last 6 months compares this calendar month to the score from 6 months ago.";

    if (!selectedKey || !peers[selectedKey]) {
      return demoJson({
        weights: weights,
        vsLabel: ytd.vsLabel,
        peers: keys.length,
        vendors: vendors,
        selected: null,
        mom: { delta: null, priorScore: null, priorLabel: null, hint: momHint },
        six: { delta: null, priorScore: null, priorLabel: null, hint: sixHint },
        trend: [],
        trendSubtitle: trendSubtitle,
      });
    }

    const selectedRow = peers[selectedKey];
    const selectedPct = percentilesFor(selectedRow);
    const built = buildVendorScore({
      percentiles: selectedPct,
      weights: weights,
      peers: peerCounts,
      raw: {
        sales: selectedRow.sales,
        gpPct: selectedRow.gpPct,
        growth: selectedRow.growthPct != null ? selectedRow.growthPct : selectedRow.growth,
        fill: selectedRow.fillPct,
        returns: selectedRow.returnPct,
      },
    });

    let rank = 0;
    for (let i = 0; i < byScore.length; i++) {
      if (byScore[i].vendor === selectedKey) {
        rank = i + 1;
        break;
      }
    }

    const metrics: Record<string, any> = {};
    for (let i = 0; i < VENDOR_SCORE_METRIC_IDS.length; i++) {
      const id = VENDOR_SCORE_METRIC_IDS[i];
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
      peers: keys.length,
      vendors: vendors,
      selected: {
        vendor: selectedRow.vendor,
        name: selectedRow.name,
        score: built.score,
        rank: rank,
        usableWeight: built.usableWeight,
        lines: selectedRow.lines,
        ytd: selectedRow.ytd,
        lytd: selectedRow.lytd,
        ytdGp: selectedRow.ytdGp,
        lytdGp: selectedRow.lytdGp,
        growth: selectedRow.growth,
        growthPct: selectedRow.growthPct,
        gp: selectedRow.gp,
        metrics: metrics,
      },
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
    return internalErrorResponse(e, "vendor-scorecard");
  }
}
