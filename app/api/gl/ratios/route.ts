import { NextResponse } from "next/server";
import { requireApiTenant } from "../../../lib/auth/sessionTenant";
import {
  addBucket,
  classifyGroup,
  computeWholesaleRatios,
  currentAssets,
  currentLiabilities,
  emptyBuckets,
  lastNMonths,
  loadGlPeriods,
  monthKey,
  monthLabel,
  parseGlQuery,
  pctChange,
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
    const byMonth: Record<string, ReturnType<typeof emptyBuckets>> = {};
    const groupLatest: Record<string, { group: string; statement: string; endBal: number; amount: number }> = {};
    const monthSet: string[] = [];

    for (let i = 0; i < loaded.periods.length; i++) {
      const row = loaded.periods[i];
      const key = monthKey(row.endDate);
      if (!key) continue;
      if (monthSet.indexOf(key) < 0) monthSet.push(key);
      if (!byMonth[key]) byMonth[key] = emptyBuckets();
      addBucket(byMonth[key], row.groupCode, row.amount, row.endBal, row.statement);
    }

    const months = lastNMonths(monthSet, 24);
    const latestKey = months.length ? months[months.length - 1] : "";
    const prevKey = months.length > 1 ? months[months.length - 2] : "";

    for (let i = 0; i < loaded.periods.length; i++) {
      const row = loaded.periods[i];
      if (monthKey(row.endDate) !== latestKey) continue;
      if (!groupLatest[row.groupCode]) {
        groupLatest[row.groupCode] = { group: row.groupCode, statement: row.statement, endBal: 0, amount: 0 };
      }
      groupLatest[row.groupCode].endBal += row.endBal;
      groupLatest[row.groupCode].amount += row.amount;
    }

    const latest = ytdFromMonths(byMonth, months, latestKey);
    const prev = prevKey ? ytdFromMonths(byMonth, months, prevKey) : emptyBuckets();
    const ytdMonths = latestKey ? parseInt(latestKey.slice(5, 7), 10) || 12 : 12;
    const now = computeWholesaleRatios(latest, ytdMonths);
    const before = computeWholesaleRatios(prev, Math.max(1, ytdMonths - 1));

    const trend = months.map((key) => {
      const ytd = ytdFromMonths(byMonth, months, key);
      const mo = parseInt(key.slice(5, 7), 10) || 12;
      const r = computeWholesaleRatios(ytd, mo);
      return {
        month: monthLabel(key + "-01"),
        currentRatio: r.currentRatio,
        quickRatio: r.quickRatio,
        grossMarginPct: r.grossMarginPct == null ? null : r.grossMarginPct * 100,
        ccc: r.ccc,
        gmroi: r.gmroi,
      };
    });

    const ca = currentAssets(latest);
    const cl = currentLiabilities(latest);
    const bsRows = Object.keys(groupLatest)
      .map((code) => {
        const g = groupLatest[code];
        const kind = classifyGroup(code);
        const value = g.statement === "BS" ? g.endBal : g.amount;
        return {
          group: code,
          kind: kind,
          statement: g.statement,
          cash: kind === "cash" ? value : null,
          currentAssets: kind === "cash" || kind === "ar" || kind === "inv" || kind === "oca" || kind === "mkt" ? value : null,
          currentAssetsExInv: kind === "cash" || kind === "ar" || kind === "oca" || kind === "mkt" ? value : null,
          currentLiabilities: kind === "ap" || kind === "ccp" || kind === "custdep" || kind === "prliab" || kind === "rentpay" || kind === "accrexp" ? value : null,
          inventory: kind === "inv" ? value : null,
          value: value,
        };
      })
      .filter((row) => row.statement === "BS")
      .sort((a, b) => a.group.localeCompare(b.group));

    const cards = [
      { key: "grossMarginPct", label: "Gross Margin %", value: now.grossMarginPct, prior: before.grossMarginPct, format: "pct", hint: "Typical electrical wholesale: 20–32%" },
      { key: "currentRatio", label: "Current Ratio", value: now.currentRatio, prior: before.currentRatio, format: "ratio", hint: "Cover short-term bills. Target 1.5–3.0x" },
      { key: "quickRatio", label: "Quick Ratio", value: now.quickRatio, prior: before.quickRatio, format: "ratio", hint: "Liquidity without waiting to sell inventory. Target ≥ 1.0x" },
      { key: "cashRatio", label: "Cash Ratio", value: now.cashRatio, prior: before.cashRatio, format: "ratio", hint: "Cash on hand vs current liabilities" },
      { key: "workingCapital", label: "Working Capital", value: now.workingCapital, prior: before.workingCapital, format: "money", hint: "Current assets minus current liabilities" },
      { key: "inventoryTurnover", label: "Inventory Turnover", value: now.inventoryTurnover, prior: before.inventoryTurnover, format: "ratio", hint: "Annualized turns. Wholesale often 6–12x" },
      { key: "dio", label: "Days Inventory (DIO)", value: now.dio, prior: before.dio, format: "days", hint: "How long stock sits. Lower is healthier cash" },
      { key: "dso", label: "Days Sales Outstanding", value: now.dso, prior: before.dso, format: "days", hint: "Customer collection lag from AR / sales" },
      { key: "dpo", label: "Days Payable Outstanding", value: now.dpo, prior: before.dpo, format: "days", hint: "Vendor payment lag from AP / COGS" },
      { key: "ccc", label: "Cash Conversion Cycle", value: now.ccc, prior: before.ccc, format: "days", hint: "DIO + DSO − DPO. The cash trapped in the trading cycle" },
      { key: "gmroi", label: "GMROI", value: now.gmroi, prior: before.gmroi, format: "ratio", hint: "Gross profit per inventory dollar. Core distributor metric" },
      { key: "inventoryToSales", label: "Inventory / Annual Sales", value: now.inventoryToSales, prior: before.inventoryToSales, format: "pct", hint: "Stock as a share of run-rate sales" },
    ].map((row) => ({
      ...row,
      mom: row.value != null && row.prior != null ? row.value - row.prior : null,
      momPct: row.value != null && row.prior != null ? pctChange(row.value, row.prior) : null,
    }));

    return NextResponse.json({
      asOf: latestKey,
      netSales: now.netSales,
      cash: now.cash,
      currentAssets: ca,
      currentLiabilities: cl,
      inventory: now.inventory,
      cards: cards,
      trend: trend,
      groups: bsRows,
      years: loaded.pair,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

function ytdFromMonths(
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
