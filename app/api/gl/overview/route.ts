import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import {
  addBucket,
  computeWholesaleRatios,
  currentAssets,
  currentLiabilities,
  emptyBuckets,
  lastNMonths,
  loadGlPeriods,
  matchesGroups,
  matchesReport,
  monthKey,
  monthLabel,
  parseGlQuery,
  uniqueSorted,
} from "../../../lib/glLib";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const companyTag = scoped.companyTag;
    const q = Object.assign({}, parseGlQuery(request), { companyTag: companyTag });
    const loaded = await loadGlPeriods(q.year, 2, companyTag);
    const catalog: string[] = [];
    const periods = loaded.periods.filter((row) => {
      if (!matchesReport(row, q.report)) return false;
      if (catalog.indexOf(row.groupCode) < 0) catalog.push(row.groupCode);
      if (!matchesGroups(row.groupCode, q.groups)) return false;
      if (q.item && row.glNum !== q.item) return false;
      return true;
    });

    const byMonth: Record<string, ReturnType<typeof emptyBuckets>> = {};
    const allMonth: Record<string, ReturnType<typeof emptyBuckets>> = {};
    const groupMonth: Record<string, Record<string, number>> = {};
    const groupYear: Record<string, Record<string, number>> = {};
    const groupLabels: Record<string, string> = {};
    const items: string[] = [];
    const groups: string[] = [];

    for (let i = 0; i < loaded.periods.length; i++) {
      const row = loaded.periods[i];
      const key = monthKey(row.endDate);
      if (!key) continue;
      if (!allMonth[key]) allMonth[key] = emptyBuckets();
      addBucket(allMonth[key], row.groupCode, row.amount, row.endBal, row.statement);
    }

    const lastBsMonth: Record<string, string> = {};

    for (let i = 0; i < periods.length; i++) {
      const row = periods[i];
      const key = monthKey(row.endDate);
      const year = String(fiscalFromDate(row.endDate) || fiscalYearFallback(row.fiscalYear));
      if (groups.indexOf(row.groupCode) < 0) groups.push(row.groupCode);
      groupLabels[row.groupCode] = row.groupDesc || row.groupCode;
      if (row.glNum && items.indexOf(row.glNum) < 0) items.push(row.glNum);
      if (!key) continue;
      if (!byMonth[key]) byMonth[key] = emptyBuckets();
      addBucket(byMonth[key], row.groupCode, row.amount, row.endBal, row.statement);
      if (!groupMonth[row.groupCode]) groupMonth[row.groupCode] = {};
      groupMonth[row.groupCode][key] = (groupMonth[row.groupCode][key] || 0) + row.amount;
      if (!groupYear[row.groupCode]) groupYear[row.groupCode] = {};
      if (row.statement === "BS") {
        const yk = row.groupCode + "|" + year;
        if (lastBsMonth[yk] !== key) {
          lastBsMonth[yk] = key;
          groupYear[row.groupCode][year] = 0;
        }
        groupYear[row.groupCode][year] += row.endBal;
      } else {
        groupYear[row.groupCode][year] = (groupYear[row.groupCode][year] || 0) + row.amount;
      }
    }

    const months = lastNMonths(Object.keys(allMonth), 24);
    const latestKey = months.length ? months[months.length - 1] : "";
    const latestBuckets = latestKey ? ytdBuckets(allMonth, months, latestKey) : emptyBuckets();
    const ytdMonths = latestKey ? parseInt(latestKey.slice(5, 7), 10) || 12 : 12;
    const ratios = computeWholesaleRatios(latestBuckets, ytdMonths);

    const series = months.map((key, idx) => {
      const snap = allMonth[key] || emptyBuckets();
      const ca = currentAssets(snap);
      const cl = currentLiabilities(snap);
      const quick = cl ? (ca - snap.inv) / cl : 0;
      const prevKey = idx > 0 ? months[idx - 1] : "";
      const prev = prevKey ? allMonth[prevKey] : null;
      const wc = ca - cl;
      const prevWc = prev ? currentAssets(prev) - currentLiabilities(prev) : wc;
      return {
        month: monthLabel(key + "-01"),
        key: key,
        quickRatio: Number((quick * 100).toFixed(2)) / 100,
        mom: wc - prevWc,
      };
    });

    const view = months.map((key) => ({
      month: monthLabel(key + "-01"),
      value: sumGroupMonth(groupMonth, q.groups, key),
    }));

    const acYear = String(loaded.pair.latest);
    const pyYear = String(loaded.pair.prior);
    const compare = groups
      .map((code) => ({
        group: code,
        label: groupLabels[code] || code,
        ac: (groupYear[code] && groupYear[code][acYear]) || 0,
        py: (groupYear[code] && groupYear[code][pyYear]) || 0,
      }))
      .filter((row) => row.ac || row.py)
      .sort((a, b) => Math.abs(b.ac) - Math.abs(a.ac))
      .slice(0, 16);

    const endBalance = periods.reduce((sum, row) => {
      if (monthKey(row.endDate) !== latestKey) return sum;
      return sum + (row.statement === "BS" ? row.endBal : row.amount);
    }, 0);

    return NextResponse.json({
      kpis: {
        endBalance: endBalance,
        netSales: ratios.netSales,
        grossMarginPct: ratios.grossMarginPct,
        quickRatio: ratios.quickRatio,
        asOf: latestKey,
        acYear: loaded.pair.latest,
        pyYear: loaded.pair.prior,
      },
      series: series,
      view: view,
      compare: compare,
      groups: uniqueSorted(catalog),
      items: uniqueSorted(items).slice(0, 400),
      reports: ["Income Statement", "Balance Sheet"],
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

function fiscalFromDate(endDate: string) {
  return endDate ? parseInt(endDate.slice(0, 4), 10) : 0;
}

function fiscalYearFallback(fiscalYear: string) {
  const m = String(fiscalYear || "").match(/[0-9]{4}/);
  return m ? parseInt(m[0], 10) : 0;
}

function sumGroupMonth(groupMonth: Record<string, Record<string, number>>, selected: string[], key: string) {
  const codes = selected.length ? selected : Object.keys(groupMonth);
  let sum = 0;
  for (let i = 0; i < codes.length; i++) sum += (groupMonth[codes[i]] && groupMonth[codes[i]][key]) || 0;
  return sum;
}

function ytdBuckets(
  byMonth: Record<string, ReturnType<typeof emptyBuckets>>,
  months: string[],
  latestKey: string
) {
  const year = latestKey.slice(0, 4);
  const out = emptyBuckets();
  const keys = Object.keys(out) as (keyof typeof out)[];
  for (let i = 0; i < months.length; i++) {
    const key = months[i];
    if (key > latestKey) continue;
    const snap = byMonth[key];
    if (!snap) continue;
    const sameYear = key.slice(0, 4) === year;
    for (let k = 0; k < keys.length; k++) {
      const field = keys[k];
      const isBs =
        field === "cash" || field === "ar" || field === "inv" || field === "oca" || field === "mkt" ||
        field === "ap" || field === "ccp" || field === "custdep" || field === "prliab" || field === "rentpay" ||
        field === "accrexp";
      if (isBs) {
        if (key === latestKey) out[field] = snap[field];
      } else if (sameYear) {
        out[field] += snap[field];
      }
    }
  }
  return out;
}
