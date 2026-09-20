/**
 * Budget vs actual for the #286 reporting package.
 * Reuses stored gl_budget versions and attachActuals. Does not invent budgets.
 * Stays off the in-flight statement column / layout / period-foundation slices.
 */

import { fiscalYearNum } from "./glLib";
import {
  attachActuals,
  getGlBudget,
  listGlBudgetLines,
  listGlBudgets,
} from "./glBudget/store";
import type { GlBudgetHeader, GlBudgetLineActual, GlBudgetStatus } from "./glBudget/types";
import {
  emptyStatementPackageBudgetRefQuery,
  filterPackageBudgetsByRef,
  packageBudgetHeadersHaveRefs,
  type StatementPackageBudgetRefQuery,
} from "./glStatementPackageRefs";

export type PackageBudgetVersion = {
  id: string;
  name: string;
  fiscalYear: string;
  status: GlBudgetStatus;
  lineCount: number;
  selected: boolean;
};

export type PackageBudgetMoneyRow = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  period: number | null;
  periodLabel: string;
  actual: number;
  budget: number;
  variance: number;
  variancePct: number | null;
};

export type PackageBudgetTotals = {
  actual: number;
  budget: number;
  variance: number;
  variancePct: number | null;
};

export type PackageBudgetComparison = {
  hasBudget: boolean;
  emptyReason: string | null;
  year: number;
  month: number | null;
  periodLabel: string;
  budgetId: string;
  budgetName: string;
  budgetStatus: string;
  versions: PackageBudgetVersion[];
  periodRows: PackageBudgetMoneyRow[];
  ytdRows: PackageBudgetMoneyRow[];
  periodTotals: PackageBudgetTotals;
  ytdTotals: PackageBudgetTotals;
};

function moneyPair(actual: number, budget: number): PackageBudgetTotals {
  const variance = actual - budget;
  const variancePct = budget ? variance / Math.abs(budget) : actual ? 1 : null;
  return {
    actual: actual,
    budget: budget,
    variance: variance,
    variancePct: variancePct,
  };
}

export function packageBudgetPeriodLabel(year: number, month: number | null) {
  if (year && month) return "FY " + year + " P" + String(month).padStart(2, "0");
  if (year) return "FY " + year;
  return "Selected period";
}

export function packageBudgetMissingMessage(year: number, month?: number | null) {
  const period = packageBudgetPeriodLabel(year, month == null ? null : month);
  return (
    "No stored budget for " +
    period +
    ". Budget comparisons were not invented. Create or import a GL budget for this fiscal year, then download the package again."
  );
}

export function packageBudgetEmptyLinesMessage(name: string, year: number) {
  return (
    "Budget \"" +
    name +
    "\" is stored for FY " +
    year +
    " but has no lines. Budget comparisons were not invented."
  );
}

export function packageBudgetNotFoundMessage(budgetId: string, year: number) {
  return (
    "Budget " +
    budgetId +
    " was not found for FY " +
    year +
    ". Budget comparisons were not invented."
  );
}

export function emptyPackageBudgetComparison(
  year: number,
  month: number | null,
  reason: string,
  versions?: PackageBudgetVersion[]
): PackageBudgetComparison {
  const zero = moneyPair(0, 0);
  return {
    hasBudget: false,
    emptyReason: reason,
    year: year,
    month: month,
    periodLabel: packageBudgetPeriodLabel(year, month),
    budgetId: "",
    budgetName: "",
    budgetStatus: "",
    versions: versions || [],
    periodRows: [],
    ytdRows: [],
    periodTotals: zero,
    ytdTotals: zero,
  };
}

export function budgetsForFiscalYear(budgets: GlBudgetHeader[], year: number) {
  const out: GlBudgetHeader[] = [];
  for (let i = 0; i < budgets.length; i++) {
    if (fiscalYearNum(budgets[i].fiscalYear) === year) out.push(budgets[i]);
  }
  return out;
}

export function pickPackageBudget(
  budgets: GlBudgetHeader[],
  year: number,
  requestedId?: string | null,
  refs?: StatementPackageBudgetRefQuery | null
): { selected: GlBudgetHeader | null; versions: GlBudgetHeader[]; reason: string | null } {
  const query = refs || emptyStatementPackageBudgetRefQuery();
  const hasRefFilter = !!(query.version || query.scope || query.branch || query.dept || query.account);
  const scoped = filterPackageBudgetsByRef(budgets, query);
  const pool = hasRefFilter && packageBudgetHeadersHaveRefs(budgets) ? scoped : budgets;
  const versions = budgetsForFiscalYear(pool, year);
  const yearVersions = budgetsForFiscalYear(budgets, year);
  const requested = String(requestedId || query.budgetId || "").trim();
  if (requested) {
    for (let i = 0; i < yearVersions.length; i++) {
      if (yearVersions[i].id === requested) {
        return { selected: yearVersions[i], versions: yearVersions, reason: null };
      }
    }
    for (let i = 0; i < budgets.length; i++) {
      if (budgets[i].id === requested) {
        return {
          selected: null,
          versions: versions,
          reason: packageBudgetNotFoundMessage(requested, year),
        };
      }
    }
    return { selected: null, versions: versions, reason: packageBudgetNotFoundMessage(requested, year) };
  }
  if (!versions.length) {
    return { selected: null, versions: versions, reason: packageBudgetMissingMessage(year, null) };
  }
  let active: GlBudgetHeader | null = null;
  let latest: GlBudgetHeader = versions[0];
  for (let i = 0; i < versions.length; i++) {
    const row = versions[i];
    if (row.status === "active" && !active) active = row;
    const stamp = String(row.updatedAt || row.createdAt || "");
    const latestStamp = String(latest.updatedAt || latest.createdAt || "");
    if (stamp && stamp > latestStamp) latest = row;
  }
  return { selected: active || latest, versions: versions, reason: null };
}

function toVersion(row: GlBudgetHeader, selectedId: string): PackageBudgetVersion {
  return {
    id: row.id,
    name: row.name,
    fiscalYear: row.fiscalYear,
    status: row.status,
    lineCount: row.lineCount,
    selected: row.id === selectedId,
  };
}

export function filterBudgetLinesForPeriod(lines: GlBudgetLineActual[], month: number | null) {
  if (!month) return lines.slice();
  const out: GlBudgetLineActual[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].period === month) out.push(lines[i]);
  }
  return out;
}

export function rollupBudgetYtd(lines: GlBudgetLineActual[], month: number | null) {
  const through = month && month >= 1 && month <= 12 ? month : 12;
  const map: Record<string, PackageBudgetMoneyRow> = {};
  const order: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.period > through) continue;
    const key = String(line.glNum || "").toLowerCase() + "|" + String(line.groupCode || "").toLowerCase();
    if (!map[key]) {
      map[key] = {
        glNum: line.glNum,
        glDesc: line.glDesc,
        groupCode: line.groupCode,
        period: null,
        periodLabel: "YTD through P" + String(through).padStart(2, "0"),
        actual: 0,
        budget: 0,
        variance: 0,
        variancePct: null,
      };
      order.push(key);
    }
    const row = map[key];
    row.actual += line.actual;
    row.budget += line.amount;
    if (line.glDesc && !row.glDesc) row.glDesc = line.glDesc;
    if (line.groupCode && !row.groupCode) row.groupCode = line.groupCode;
  }
  const out: PackageBudgetMoneyRow[] = [];
  for (let i = 0; i < order.length; i++) {
    const row = map[order[i]];
    const money = moneyPair(row.actual, row.budget);
    row.variance = money.variance;
    row.variancePct = money.variancePct;
    out.push(row);
  }
  return out;
}

function asPeriodRow(line: GlBudgetLineActual): PackageBudgetMoneyRow {
  const money = moneyPair(line.actual, line.amount);
  return {
    glNum: line.glNum,
    glDesc: line.glDesc,
    groupCode: line.groupCode,
    period: line.period,
    periodLabel: line.periodLabel || "P" + line.period,
    actual: money.actual,
    budget: money.budget,
    variance: money.variance,
    variancePct: money.variancePct,
  };
}

function totalsFor(rows: PackageBudgetMoneyRow[]): PackageBudgetTotals {
  let actual = 0;
  let budget = 0;
  for (let i = 0; i < rows.length; i++) {
    actual += rows[i].actual;
    budget += rows[i].budget;
  }
  return moneyPair(actual, budget);
}

export function buildPackageBudgetComparison(input: {
  year: number;
  month: number | null;
  selected: GlBudgetHeader | null;
  versions: GlBudgetHeader[];
  lines: GlBudgetLineActual[];
  reason?: string | null;
}): PackageBudgetComparison {
  const versions: PackageBudgetVersion[] = [];
  const selectedId = input.selected ? input.selected.id : "";
  for (let i = 0; i < input.versions.length; i++) {
    versions.push(toVersion(input.versions[i], selectedId));
  }
  if (!input.selected) {
    return emptyPackageBudgetComparison(
      input.year,
      input.month,
      input.reason || packageBudgetMissingMessage(input.year, input.month),
      versions
    );
  }
  if (!input.lines.length) {
    return emptyPackageBudgetComparison(
      input.year,
      input.month,
      packageBudgetEmptyLinesMessage(input.selected.name, input.year),
      versions
    );
  }
  const periodRows = filterBudgetLinesForPeriod(input.lines, input.month).map(asPeriodRow);
  const ytdRows = rollupBudgetYtd(input.lines, input.month);
  return {
    hasBudget: true,
    emptyReason: null,
    year: input.year,
    month: input.month,
    periodLabel: packageBudgetPeriodLabel(input.year, input.month),
    budgetId: input.selected.id,
    budgetName: input.selected.name,
    budgetStatus: input.selected.status,
    versions: versions,
    periodRows: periodRows,
    ytdRows: ytdRows,
    periodTotals: totalsFor(periodRows),
    ytdTotals: totalsFor(ytdRows),
  };
}

export function packageBudgetCoverValue(cmp: PackageBudgetComparison) {
  if (!cmp.hasBudget) return cmp.emptyReason || packageBudgetMissingMessage(cmp.year, cmp.month);
  const status = cmp.budgetStatus ? " (" + cmp.budgetStatus + ")" : "";
  const extra =
    cmp.versions.length > 1 ? "  ·  " + cmp.versions.length + " versions for this FY" : "";
  return cmp.budgetName + status + extra;
}

export async function loadStatementPackageBudget(opts: {
  tenantId?: string | null;
  companyTag: string | null;
  year: number;
  month: number | null;
  budgetId?: string | null;
  refs?: StatementPackageBudgetRefQuery | null;
}): Promise<PackageBudgetComparison> {
  const year = opts.year || 0;
  const month = opts.month && opts.month >= 1 && opts.month <= 12 ? opts.month : null;
  if (!opts.tenantId) {
    return emptyPackageBudgetComparison(year, month, packageBudgetMissingMessage(year, month));
  }
  if (!year) {
    return emptyPackageBudgetComparison(0, month, packageBudgetMissingMessage(0, month));
  }
  try {
    const budgets = await listGlBudgets(opts.tenantId);
    const picked = pickPackageBudget(budgets, year, opts.budgetId || (opts.refs && opts.refs.budgetId), opts.refs);
    if (!picked.selected) {
      return buildPackageBudgetComparison({
        year: year,
        month: month,
        selected: null,
        versions: picked.versions,
        lines: [],
        reason: picked.reason,
      });
    }
    const header = (await getGlBudget(opts.tenantId, picked.selected.id)) || picked.selected;
    const lines = await listGlBudgetLines(opts.tenantId, header.id);
    const withActuals = await attachActuals(opts.companyTag, header, lines);
    return buildPackageBudgetComparison({
      year: year,
      month: month,
      selected: header,
      versions: picked.versions,
      lines: withActuals.lines,
    });
  } catch (err: any) {
    const msg = err && err.message ? String(err.message) : "Failed to load stored budgets.";
    return emptyPackageBudgetComparison(year, month, msg);
  }
}
