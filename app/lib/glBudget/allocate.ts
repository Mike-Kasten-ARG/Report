/**
 * Annual → fiscal-period budget allocation (Coder 2 / Phase 2).
 *
 * Spreads an annual amount across the 12 fiscal periods using the same
 * `reportingPeriodKey` contract as `app/lib/financial-reporting` (fyYYYY-pNN).
 * Does not import that barrel or `period.ts` — those pull `glStatement` and
 * would cycle through this file during `next build`.
 * Does not invent calendar-month math, import UI, or branch scope.
 *
 *   import {
 *     allocateAnnualAmount,
 *     periodizeBudgetLines,
 *     isAnnualBudgetLine,
 *   } from "app/lib/glBudget/allocate";
 *
 * Coder 1 import can call `periodizeBudgetLines` before upsert. This lane
 * also periodizes at statement load so annual-shaped lines reach the P&L.
 *
 * Formulas:
 *   period amount = round-to-cent(annual) split evenly; remainder cents
 *   land on the last fiscal period so Σ periods = annual.
 *   YTD budget (P&L) = Σ period amounts where fiscalPeriod ≤ as-of period.
 *   Var $ = Actual YTD − Budget YTD
 *   Var % = Var $ / |Budget YTD|  (null when budget is 0 and actual ≠ 0)
 *
 * Empty / non-finite / $0 annual → no period lines (not a silent $0).
 */

export const FISCAL_PERIODS_PER_YEAR = 12;

function padPeriod(n: number) {
  return n < 10 ? "0" + n : String(n);
}

/** Same string as financial-reporting `reportingPeriodKey` (fy2026-p01). */
export function reportingPeriodKey(fiscalYear: number, fiscalPeriod: number) {
  return "fy" + fiscalYear + "-p" + padPeriod(fiscalPeriod);
}

export type BudgetLineGrain = "annual" | "period";

export type FiscalPeriodSlot = {
  fiscalYear: number;
  fiscalPeriod: number;
  key: string;
};

export type AnnualBudgetSource = {
  glNum: string;
  groupCode: string;
  glDesc?: string;
  amount: number;
  period?: number | null;
  grain?: BudgetLineGrain | string | null;
};

export type AllocatedBudgetLine = {
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  periodKey: string;
  amount: number;
};

export type PeriodizeResult = {
  lines: AllocatedBudgetLine[];
  allocated: boolean;
  annualLineCount: number;
  periodLineCount: number;
  insufficient: boolean;
  reason: string;
};

const ANNUAL_PERIOD_TOKENS: Record<string, boolean> = {
  annual: true,
  year: true,
  fy: true,
  yr: true,
  total: true,
  "full-year": true,
  fullyear: true,
  "full_year": true,
  ytd: false,
};

export function isAnnualPeriodToken(value: unknown): boolean {
  const text = String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  if (!text) return true;
  if (text === "0" || text === "13") return true;
  if (ANNUAL_PERIOD_TOKENS[text] === true) return true;
  return /^(annual|full-?year|year-?total)$/.test(text);
}

export function isAnnualBudgetLine(line: {
  period?: number | null;
  grain?: string | null;
}): boolean {
  const grain = String(line.grain || "")
    .trim()
    .toLowerCase();
  if (grain === "period") return false;
  if (grain === "annual" || grain === "year" || grain === "fy") return true;
  const period = line.period;
  if (period == null || period === 0 || period === 13) return true;
  return false;
}

/** 12 fiscal-period slots. Overlay catalog rows when present; never invent a 13th period. */
export function fiscalPeriodSlots(
  fiscalYear: number,
  catalog?: Array<{ fiscalYear: number; fiscalPeriod: number; key: string }>
): FiscalPeriodSlot[] {
  if (!fiscalYear || fiscalYear < 1900 || fiscalYear > 2100) return [];
  const byPeriod: Record<number, { fiscalYear: number; fiscalPeriod: number; key: string }> = {};
  if (catalog && catalog.length) {
    for (let i = 0; i < catalog.length; i++) {
      const row = catalog[i];
      if (row.fiscalYear !== fiscalYear) continue;
      if (row.fiscalPeriod < 1 || row.fiscalPeriod > FISCAL_PERIODS_PER_YEAR) continue;
      if (!byPeriod[row.fiscalPeriod]) byPeriod[row.fiscalPeriod] = row;
    }
  }
  const out: FiscalPeriodSlot[] = [];
  for (let p = 1; p <= FISCAL_PERIODS_PER_YEAR; p++) {
    const hit = byPeriod[p];
    out.push({
      fiscalYear: fiscalYear,
      fiscalPeriod: p,
      key: hit ? hit.key : reportingPeriodKey(fiscalYear, p),
    });
  }
  return out;
}

function moneyKey(glNum: string, groupCode: string) {
  return String(glNum || "")
    .trim()
    .toLowerCase() +
    "|" +
    String(groupCode || "")
      .trim()
      .toUpperCase();
}

/**
 * Even split of an annual amount onto fiscal period slots.
 * Uses integer cents so the allocated rows sum back to the annual total.
 * Last slot absorbs the remainder. Empty / non-finite / 0 → [].
 */
export function allocateAnnualAmount(
  annual: number,
  slots: FiscalPeriodSlot[]
): Array<FiscalPeriodSlot & { amount: number }> {
  if (!slots.length) return [];
  if (annual == null || !Number.isFinite(annual) || annual === 0) return [];
  const sign = annual < 0 ? -1 : 1;
  const cents = Math.round(Math.abs(annual) * 100);
  if (!cents) return [];
  const n = slots.length;
  const base = Math.trunc(cents / n);
  const rem = cents - base * n;
  const out: Array<FiscalPeriodSlot & { amount: number }> = [];
  for (let i = 0; i < n; i++) {
    const piece = i === n - 1 ? base + rem : base;
    out.push({
      fiscalYear: slots[i].fiscalYear,
      fiscalPeriod: slots[i].fiscalPeriod,
      key: slots[i].key,
      amount: (sign * piece) / 100,
    });
  }
  return out;
}

export function allocateAnnualBudgetLines(
  sources: AnnualBudgetSource[],
  fiscalYear: number,
  catalog?: Array<{ fiscalYear: number; fiscalPeriod: number; key: string }>
): AllocatedBudgetLine[] {
  const slots = fiscalPeriodSlots(fiscalYear, catalog);
  if (!slots.length) return [];
  const out: AllocatedBudgetLine[] = [];
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    const spread = allocateAnnualAmount(Number(src.amount), slots);
    for (let p = 0; p < spread.length; p++) {
      out.push({
        glNum: String(src.glNum || "").trim(),
        groupCode: String(src.groupCode || "").trim(),
        glDesc: String(src.glDesc || "").trim(),
        period: spread[p].fiscalPeriod,
        periodKey: spread[p].key,
        amount: spread[p].amount,
      });
    }
  }
  return out;
}

/**
 * Period-grain lines pass through. Annual-grain lines (period 0 / grain=annual)
 * spread across P01–P12. If the same account already has period lines, those
 * win and the annual row is ignored (no double count).
 */
export function periodizeBudgetLines(
  lines: AnnualBudgetSource[],
  fiscalYear: number,
  catalog?: Array<{ fiscalYear: number; fiscalPeriod: number; key: string }>
): PeriodizeResult {
  const empty: PeriodizeResult = {
    lines: [],
    allocated: false,
    annualLineCount: 0,
    periodLineCount: 0,
    insufficient: false,
    reason: "",
  };
  if (!lines || !lines.length) return empty;

  const annualByKey: Record<string, AnnualBudgetSource> = {};
  const periodLines: AllocatedBudgetLine[] = [];
  let annualLineCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const glNum = String(line.glNum || "").trim();
    const groupCode = String(line.groupCode || "").trim();
    const amount = Number(line.amount);
    if (!glNum && !groupCode) continue;
    if (isAnnualBudgetLine(line)) {
      annualLineCount += 1;
      const key = moneyKey(glNum, groupCode);
      if (!annualByKey[key]) {
        annualByKey[key] = {
          glNum: glNum,
          groupCode: groupCode,
          glDesc: String(line.glDesc || "").trim(),
          amount: 0,
          grain: "annual",
        };
      }
      if (Number.isFinite(amount)) annualByKey[key].amount += amount;
      if (line.glDesc && !annualByKey[key].glDesc) annualByKey[key].glDesc = String(line.glDesc).trim();
      continue;
    }
    const period = Number(line.period);
    if (!Number.isInteger(period) || period < 1 || period > FISCAL_PERIODS_PER_YEAR) continue;
    if (!Number.isFinite(amount)) continue;
    periodLines.push({
      glNum: glNum,
      groupCode: groupCode,
      glDesc: String(line.glDesc || "").trim(),
      period: period,
      periodKey: reportingPeriodKey(fiscalYear || 0, period),
      amount: amount,
    });
  }

  const periodKeys: Record<string, boolean> = {};
  for (let i = 0; i < periodLines.length; i++) {
    periodKeys[moneyKey(periodLines[i].glNum, periodLines[i].groupCode)] = true;
  }

  const toAllocate: AnnualBudgetSource[] = [];
  const annualKeys = Object.keys(annualByKey);
  for (let i = 0; i < annualKeys.length; i++) {
    if (!periodKeys[annualKeys[i]]) toAllocate.push(annualByKey[annualKeys[i]]);
  }

  if (!toAllocate.length) {
    return {
      lines: periodLines,
      allocated: false,
      annualLineCount: annualLineCount,
      periodLineCount: periodLines.length,
      insufficient: false,
      reason: "",
    };
  }

  if (!fiscalYear) {
    return {
      lines: periodLines,
      allocated: false,
      annualLineCount: annualLineCount,
      periodLineCount: periodLines.length,
      insufficient: true,
      reason: "Fiscal year is missing — annual budget was not spread into periods and is not shown as $0.",
    };
  }

  const allocated = allocateAnnualBudgetLines(toAllocate, fiscalYear, catalog);
  if (!allocated.length && !periodLines.length) {
    return {
      lines: [],
      allocated: false,
      annualLineCount: annualLineCount,
      periodLineCount: 0,
      insufficient: true,
      reason: "Annual budget amounts were empty — Budget / Var $ / Var % stay blank, not $0.",
    };
  }

  return {
    lines: periodLines.concat(allocated),
    allocated: allocated.length > 0,
    annualLineCount: annualLineCount,
    periodLineCount: periodLines.length,
    insufficient: false,
    reason: "",
  };
}

export function budgetEmptyMessage(kind: "empty" | "insufficient", budgetName?: string | null) {
  if (kind === "insufficient") {
    const name = String(budgetName || "").trim();
    return name
      ? "Budget " + name + " has no usable lines for this period. Amounts are not invented as $0."
      : "Budget lines are missing or could not be allocated to fiscal periods. Amounts are not invented as $0.";
  }
  return "No budget for this fiscal year. Actuals still show. Budget, Var $, and Var % stay blank — not $0.";
}
