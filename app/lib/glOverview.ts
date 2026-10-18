/**
 * GL Overview / Ratios payload from already-unpacked nte_glb periods.
 * As-of is latest actuals, capped at the current calendar period.
 */

import {
  addBucket,
  computeWholesaleRatios,
  currentAssets,
  currentLiabilities,
  emptyBuckets,
  lastNMonths,
  matchesGroups,
  matchesReport,
  monthKey,
  monthLabel,
  pctChange,
  uniqueSorted,
  type BucketKindSeen,
  type BucketSums,
  type GlPeriod,
  type GlReport,
} from "./glLib";
import { classifyGroup } from "./glLib";
import {
  budgetFutureNote,
  currentCalendarMonthKey,
  glMonthKind,
  includeInActualYearTotals,
  resolveGlAsOfMonthKey,
  splitGlMonthKeys,
  type GlMonthKind,
} from "./glAsOf";

export type GlOverviewQuery = {
  year: number | null;
  month: number | null;
  report: GlReport;
  groups: string[];
  item: string | null;
};

export type GlOverviewPoint = {
  month: string;
  key: string;
  kind: GlMonthKind;
  kindLabel: string;
  quickRatio: number | null;
  mom: number;
  value: number;
};

function kindLabel(kind: GlMonthKind) {
  return kind === "future" ? "Budget / Future" : "Actual";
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

export function ytdBucketsThrough(
  byMonth: Record<string, BucketSums>,
  months: string[],
  asOfKey: string
) {
  const year = asOfKey.slice(0, 4);
  const out = emptyBuckets();
  const keys = Object.keys(out) as (keyof BucketSums)[];
  for (let i = 0; i < months.length; i++) {
    const key = months[i];
    if (key > asOfKey) continue;
    const snap = byMonth[key];
    if (!snap) continue;
    const sameYear = key.slice(0, 4) === year;
    for (let k = 0; k < keys.length; k++) {
      const field = keys[k];
      const isBs =
        field === "cash" ||
        field === "ar" ||
        field === "inv" ||
        field === "oca" ||
        field === "mkt" ||
        field === "ap" ||
        field === "ccp" ||
        field === "custdep" ||
        field === "prliab" ||
        field === "taxpay" ||
        field === "othcurli" ||
        field === "rentpay" ||
        field === "accrexp" ||
        field === "curasts" ||
        field === "curlia" ||
        field === "ltlia";
      if (isBs) {
        if (key === asOfKey) out[field] = snap[field];
      } else if (sameYear) {
        out[field] += snap[field];
      }
    }
  }
  return out;
}

export function buildGlOverviewModel(
  loaded: { periods: GlPeriod[]; pair: { latest: number; prior: number } },
  q: GlOverviewQuery,
  now?: Date
) {
  const catalog: string[] = [];
  const periods = loaded.periods.filter(function (row) {
    if (!matchesReport(row, q.report)) return false;
    if (catalog.indexOf(row.groupCode) < 0) catalog.push(row.groupCode);
    if (!matchesGroups(row.groupCode, q.groups)) return false;
    if (q.item && row.glNum !== q.item) return false;
    return true;
  });

  const byMonth: Record<string, BucketSums> = {};
  const allMonth: Record<string, BucketSums> = {};
  const groupMonth: Record<string, Record<string, number>> = {};
  const groupYear: Record<string, Record<string, number>> = {};
  const groupLabels: Record<string, string> = {};
  const items: string[] = [];
  const groups: string[] = [];
  const seen: BucketKindSeen = new Set();

  for (let i = 0; i < loaded.periods.length; i++) {
    const row = loaded.periods[i];
    const key = monthKey(row.endDate);
    if (!key) continue;
    if (!allMonth[key]) allMonth[key] = emptyBuckets();
    addBucket(allMonth[key], row.groupCode, row.amount, row.endBal, row.statement, seen);
  }

  const asOfKey = resolveGlAsOfMonthKey(loaded.periods, q.year, q.month, now);
  const capKey = currentCalendarMonthKey(now);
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
    addBucket(byMonth[key], row.groupCode, row.amount, row.endBal, row.statement, seen);
    if (!groupMonth[row.groupCode]) groupMonth[row.groupCode] = {};
    groupMonth[row.groupCode][key] = (groupMonth[row.groupCode][key] || 0) + row.amount;
    if (!includeInActualYearTotals(key, asOfKey)) continue;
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

  const split = splitGlMonthKeys(Object.keys(allMonth), asOfKey, capKey);
  const actualMonths = lastNMonths(split.actual, 24);
  const months = actualMonths.concat(split.future);
  const latestBuckets = asOfKey ? ytdBucketsThrough(allMonth, actualMonths, asOfKey) : emptyBuckets();
  const ytdMonths = asOfKey ? parseInt(asOfKey.slice(5, 7), 10) || 12 : 12;
  const ratios = computeWholesaleRatios(latestBuckets, ytdMonths, seen);

  const series: GlOverviewPoint[] = months.map(function (key, idx) {
    const snap = allMonth[key] || emptyBuckets();
    const ca = currentAssets(snap);
    const cl = currentLiabilities(snap);
    const canQuick = !!ratios.quickRatio || ratios.quickRatio === 0;
    const quick = canQuick && cl ? (ca - snap.inv) / cl : null;
    const prevKey = idx > 0 ? months[idx - 1] : "";
    const prev = prevKey && glMonthKind(prevKey, asOfKey, capKey) === "actual" ? allMonth[prevKey] : null;
    const wc = ca - cl;
    const prevWc = prev ? currentAssets(prev) - currentLiabilities(prev) : wc;
    const kind = glMonthKind(key, asOfKey, capKey);
    return {
      month: monthLabel(key + "-01"),
      key: key,
      kind: kind,
      kindLabel: kindLabel(kind),
      quickRatio: quick == null ? null : Number((quick * 100).toFixed(2)) / 100,
      mom: kind === "actual" ? wc - prevWc : 0,
      value: sumGroupMonth(groupMonth, q.groups, key),
    };
  });

  const actualSeries = series.filter(function (row) {
    return row.kind === "actual";
  });
  const futureSeries = series.filter(function (row) {
    return row.kind === "future";
  });

  const acYear = String(loaded.pair.latest);
  const pyYear = String(loaded.pair.prior);
  const compare = groups
    .map(function (code) {
      return {
        group: code,
        label: groupLabels[code] || code,
        ac: (groupYear[code] && groupYear[code][acYear]) || 0,
        py: (groupYear[code] && groupYear[code][pyYear]) || 0,
      };
    })
    .filter(function (row) {
      return row.ac || row.py;
    })
    .sort(function (a, b) {
      return Math.abs(b.ac) - Math.abs(a.ac);
    })
    .slice(0, 16);

  const endBalance = periods.reduce(function (sum, row) {
    if (monthKey(row.endDate) !== asOfKey) return sum;
    return sum + (row.statement === "BS" ? row.endBal : row.amount);
  }, 0);

  return {
    kpis: {
      endBalance: endBalance,
      netSales: ratios.netSales,
      grossMarginPct: ratios.grossMarginPct,
      quickRatio: ratios.quickRatio,
      netSalesInsufficient: ratios.netSales == null,
      grossMarginInsufficient: ratios.grossMarginPct == null,
      quickRatioInsufficient: ratios.quickRatio == null,
      asOf: asOfKey,
      asOfKind: "actual" as const,
      acYear: loaded.pair.latest,
      pyYear: loaded.pair.prior,
    },
    series: series,
    actualSeries: actualSeries,
    futureSeries: futureSeries,
    futureNote: budgetFutureNote(
      futureSeries.map(function (row) {
        return row.key;
      })
    ),
    view: actualSeries.map(function (row) {
      return { month: row.month, key: row.key, kind: row.kind, kindLabel: row.kindLabel, value: row.value };
    }),
    futureView: futureSeries.map(function (row) {
      return { month: row.month, key: row.key, kind: row.kind, kindLabel: row.kindLabel, value: row.value };
    }),
    compare: compare,
    groups: uniqueSorted(catalog),
    items: uniqueSorted(items).slice(0, 400),
    reports: ["Income Statement", "Balance Sheet"],
  };
}

export function buildGlRatiosModel(
  loaded: { periods: GlPeriod[]; pair: { latest: number; prior: number } },
  q?: { year?: number | null; month?: number | null } | null,
  now?: Date
) {
  const byMonth: Record<string, BucketSums> = {};
  const groupLatest: Record<string, { group: string; statement: string; endBal: number; amount: number }> = {};
  const monthSet: string[] = [];
  const seen: BucketKindSeen = new Set();

  for (let i = 0; i < loaded.periods.length; i++) {
    const row = loaded.periods[i];
    const key = monthKey(row.endDate);
    if (!key) continue;
    if (monthSet.indexOf(key) < 0) monthSet.push(key);
    if (!byMonth[key]) byMonth[key] = emptyBuckets();
    addBucket(byMonth[key], row.groupCode, row.amount, row.endBal, row.statement, seen);
  }

  const asOfKey = resolveGlAsOfMonthKey(loaded.periods, q && q.year, q && q.month, now);
  const capKey = currentCalendarMonthKey(now);
  const split = splitGlMonthKeys(monthSet, asOfKey, capKey);
  const actualMonths = lastNMonths(split.actual, 24);
  const prevKey = actualMonths.length > 1 ? actualMonths[actualMonths.length - 2] : "";

  for (let i = 0; i < loaded.periods.length; i++) {
    const row = loaded.periods[i];
    if (monthKey(row.endDate) !== asOfKey) continue;
    if (!groupLatest[row.groupCode]) {
      groupLatest[row.groupCode] = { group: row.groupCode, statement: row.statement, endBal: 0, amount: 0 };
    }
    groupLatest[row.groupCode].endBal += row.endBal;
    groupLatest[row.groupCode].amount += row.amount;
  }

  const latest = asOfKey ? ytdBucketsThrough(byMonth, actualMonths, asOfKey) : emptyBuckets();
  const prev = prevKey ? ytdBucketsThrough(byMonth, actualMonths, prevKey) : emptyBuckets();
  const ytdMonths = asOfKey ? parseInt(asOfKey.slice(5, 7), 10) || 12 : 12;
  const nowRatios = computeWholesaleRatios(latest, ytdMonths, seen);
  const before = computeWholesaleRatios(prev, Math.max(1, ytdMonths - 1), seen);

  const trend = actualMonths.map(function (key) {
    const ytd = ytdBucketsThrough(byMonth, actualMonths, key);
    const mo = parseInt(key.slice(5, 7), 10) || 12;
    const r = computeWholesaleRatios(ytd, mo, seen);
    return {
      month: monthLabel(key + "-01"),
      key: key,
      kind: "actual" as const,
      kindLabel: "Actual",
      currentRatio: r.currentRatio,
      quickRatio: r.quickRatio,
      grossMarginPct: r.grossMarginPct == null ? null : r.grossMarginPct * 100,
      ccc: r.ccc,
      gmroi: r.gmroi,
    };
  });
  const futureTrend = split.future.map(function (key) {
    return {
      month: monthLabel(key + "-01"),
      key: key,
      kind: "future" as const,
      kindLabel: "Budget / Future",
      currentRatio: null,
      quickRatio: null,
      grossMarginPct: null,
      ccc: null,
      gmroi: null,
    };
  });

  const ca = currentAssets(latest);
  const cl = currentLiabilities(latest);
  const bsRows = Object.keys(groupLatest)
    .map(function (code) {
      const g = groupLatest[code];
      const kind = classifyGroup(code);
      const value = g.statement === "BS" ? g.endBal : g.amount;
      return {
        group: code,
        kind: kind,
        statement: g.statement,
        cash: kind === "cash" ? value : null,
        currentAssets: kind === "cash" || kind === "ar" || kind === "inv" || kind === "oca" || kind === "mkt" || kind === "curasts" ? value : null,
        currentAssetsExInv: kind === "cash" || kind === "ar" || kind === "oca" || kind === "mkt" ? value : null,
        currentLiabilities:
          kind === "ap" || kind === "ccp" || kind === "custdep" || kind === "prliab" || kind === "rentpay" || kind === "accrexp" || kind === "curlia"
            ? value
            : null,
        inventory: kind === "inv" ? value : null,
        value: value,
      };
    })
    .filter(function (row) {
      return row.statement === "BS";
    })
    .sort(function (a, b) {
      return a.group.localeCompare(b.group);
    });

  const cards = [
    { key: "grossMarginPct", label: "Gross Margin %", value: nowRatios.grossMarginPct, prior: before.grossMarginPct, format: "pct", hint: "Typical electrical wholesale: 20–32%" },
    { key: "currentRatio", label: "Current Ratio", value: nowRatios.currentRatio, prior: before.currentRatio, format: "ratio", hint: "Cover short-term bills. Target 1.5–3.0x" },
    { key: "quickRatio", label: "Quick Ratio", value: nowRatios.quickRatio, prior: before.quickRatio, format: "ratio", hint: "Liquidity without waiting to sell inventory. Target ≥ 1.0x" },
    { key: "cashRatio", label: "Cash Ratio", value: nowRatios.cashRatio, prior: before.cashRatio, format: "ratio", hint: "Cash on hand vs current liabilities" },
    { key: "workingCapital", label: "Working Capital", value: nowRatios.workingCapital, prior: before.workingCapital, format: "money", hint: "Current assets minus current liabilities" },
    { key: "inventoryTurnover", label: "Inventory Turnover", value: nowRatios.inventoryTurnover, prior: before.inventoryTurnover, format: "ratio", hint: "Annualized turns. Wholesale often 6–12x" },
    { key: "dio", label: "Days Inventory (DIO)", value: nowRatios.dio, prior: before.dio, format: "days", hint: "How long stock sits. Lower is healthier cash" },
    { key: "dso", label: "Days Sales Outstanding", value: nowRatios.dso, prior: before.dso, format: "days", hint: "Customer collection lag from AR / sales" },
    { key: "dpo", label: "Days Payable Outstanding", value: nowRatios.dpo, prior: before.dpo, format: "days", hint: "Vendor payment lag from AP / COGS" },
    { key: "ccc", label: "Cash Conversion Cycle", value: nowRatios.ccc, prior: before.ccc, format: "days", hint: "DIO + DSO − DPO. The cash trapped in the trading cycle" },
    { key: "gmroi", label: "GMROI", value: nowRatios.gmroi, prior: before.gmroi, format: "ratio", hint: "Gross profit per inventory dollar. Core distributor metric" },
    { key: "inventoryToSales", label: "Inventory / Annual Sales", value: nowRatios.inventoryToSales, prior: before.inventoryToSales, format: "pct", hint: "Stock as a share of run-rate sales" },
  ].map(function (row) {
    const insufficient = row.value == null;
    return {
      ...row,
      insufficientData: insufficient,
      mom: row.value != null && row.prior != null ? row.value - row.prior : null,
      momPct: row.value != null && row.prior != null ? pctChange(row.value, row.prior) : null,
    };
  });

  return {
    asOf: asOfKey,
    asOfKind: "actual" as const,
    netSales: nowRatios.netSales,
    cash: nowRatios.cash,
    currentAssets: ca,
    currentLiabilities: cl,
    inventory: nowRatios.inventory,
    cards: cards,
    trend: trend,
    futureTrend: futureTrend,
    futureNote: budgetFutureNote(split.future),
    groups: bsRows,
    years: loaded.pair,
  };
}
