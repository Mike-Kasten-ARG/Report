const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fiscalYearNum(value: unknown) {
  const text = String(value == null ? "" : value).trim();
  if (!text) return 0;
  const m4 = text.match(/[0-9]{4}/);
  if (m4) return parseInt(m4[0], 10);
  const m2 = text.match(/(^|[^0-9])([0-9]{2})([^0-9]|$)/);
  if (m2) {
    const n = parseInt(m2[2], 10);
    return n >= 70 ? 1900 + n : 2000 + n;
  }
  return 0;
}

const GROUP_NAMES: Record<string, string> = {
  COS: "Cost of sales",
  COGS: "Cost of sales",
  GAE: "General admin",
  INS: "Insurance",
  LABEXP: "Labor",
  MARKET: "Marketing",
  OPE: "Operating expenses",
  PSI: "Product sales",
  IS: "Other",
};

const VERSION_RANK: Record<string, number> = {
  original: 0,
  revised: 1,
  forecast: 2,
};

export type BudgetDashCandidate = {
  id: string;
  fiscalYear: string;
  status: string;
  versionKind: string;
  updatedAt: string | null;
};

export type BudgetDashLine = {
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  periodLabel: string;
  amount: number;
  actual: number;
};

export type BudgetDashMonth = {
  period: number;
  label: string;
  budget: number;
  actual: number | null;
  variance: number | null;
};

export type BudgetDashGroup = {
  code: string;
  name: string;
  budget: number;
  actual: number | null;
  variance: number | null;
  variancePct: number | null;
};

export type BudgetDashAccount = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  groupName: string;
  budget: number;
  actual: number | null;
  variance: number | null;
  variancePct: number | null;
};

export type BudgetDashboard = {
  asOfPeriod: number;
  windowLabel: string;
  hasActuals: boolean;
  annualBudget: number;
  monthlyBudget: number;
  ytdBudget: number;
  ytdActual: number | null;
  variance: number | null;
  variancePct: number | null;
  accountCount: number;
  lineCount: number;
  months: BudgetDashMonth[];
  groups: BudgetDashGroup[];
  accounts: BudgetDashAccount[];
};

function cents(n: number) {
  return Math.round(n * 100) / 100;
}

function variancePct(variance: number, budget: number): number | null {
  if (!budget) return variance ? 1 : null;
  return variance / Math.abs(budget);
}

function monthFromLabel(raw: string) {
  const named = String(raw || "").match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i);
  if (!named) return "";
  const text = named[1];
  return text.charAt(0).toUpperCase() + text.slice(1, 3).toLowerCase();
}

export function budgetGroupName(code: string, catalogDesc?: string) {
  const raw = String(code || "").trim();
  const desc = String(catalogDesc || "").trim();
  const technical = !desc || desc.toLowerCase() === raw.toLowerCase() || /catch-all|dedupe|\bsql\b|todo\(backend\)/i.test(desc);
  if (!technical) return desc;
  const known = GROUP_NAMES[raw.toUpperCase()];
  if (known) return known;
  return raw || "Ungrouped";
}

/** How many fiscal periods have closed enough to compare. Future years stay at 0. */
export function budgetAsOfPeriod(fiscalYear: string, now: Date) {
  const year = fiscalYearNum(fiscalYear);
  if (!year) return 12;
  const current = now.getFullYear();
  if (year < current) return 12;
  if (year > current) return 0;
  return now.getMonth() + 1;
}

export function budgetWindowLabel(asOfPeriod: number) {
  if (asOfPeriod <= 0) return "Full-year plan";
  if (asOfPeriod >= 12) return "Full year";
  return "Jan–" + MONTHS[asOfPeriod - 1];
}

export function pickBudgetDashboard<T extends BudgetDashCandidate>(
  budgets: T[],
  opts: { budgetId?: string; year?: number }
): T | null {
  const id = String(opts.budgetId || "").trim();
  if (id) {
    for (let i = 0; i < budgets.length; i++) {
      if (budgets[i].id === id) return budgets[i];
    }
    return null;
  }
  if (!budgets.length) return null;
  const year = opts.year && opts.year >= 1900 && opts.year <= 2100 ? opts.year : 0;
  const ranked = budgets.slice().sort(function (a, b) {
    const aActive = a.status === "active" ? 0 : 1;
    const bActive = b.status === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    if (year) {
      const aMatch = fiscalYearNum(a.fiscalYear) === year ? 0 : 1;
      const bMatch = fiscalYearNum(b.fiscalYear) === year ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    const yearDelta = fiscalYearNum(b.fiscalYear) - fiscalYearNum(a.fiscalYear);
    if (yearDelta) return yearDelta;
    const aVer = VERSION_RANK[a.versionKind] == null ? 9 : VERSION_RANK[a.versionKind];
    const bVer = VERSION_RANK[b.versionKind] == null ? 9 : VERSION_RANK[b.versionKind];
    if (aVer !== bVer) return aVer - bVer;
    const aTime = a.updatedAt || "";
    const bTime = b.updatedAt || "";
    if (aTime !== bTime) return aTime < bTime ? 1 : -1;
    return a.id < b.id ? -1 : 1;
  });
  return ranked[0];
}

export function buildBudgetDashboard(
  lines: BudgetDashLine[],
  opts: { asOfPeriod: number; groupNames?: Record<string, string> }
): BudgetDashboard {
  const asOf = Math.max(0, Math.min(12, Math.round(opts.asOfPeriod) || 0));
  const names = opts.groupNames || {};
  const months: { budget: number; actual: number; label: string }[] = [];
  for (let p = 0; p < 12; p++) months.push({ budget: 0, actual: 0, label: "" });
  const groups: Record<string, { budget: number; actual: number; name: string }> = {};
  const groupOrder: string[] = [];
  const accounts: Record<string, { glNum: string; glDesc: string; groupCode: string; budget: number; actual: number }> = {};
  const accountOrder: string[] = [];
  let lineCount = 0;
  let hasActuals = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const period = Math.round(line.period);
    if (period < 1 || period > 12) continue;
    lineCount += 1;
    const amount = Number(line.amount) || 0;
    const actual = Number(line.actual) || 0;
    if (Math.abs(actual) > 0.004) hasActuals = true;
    const slot = months[period - 1];
    slot.budget += amount;
    slot.actual += actual;
    if (!slot.label) slot.label = monthFromLabel(line.periodLabel);

    const code = String(line.groupCode || "").trim();
    if (!groups[code]) {
      groups[code] = { budget: 0, actual: 0, name: budgetGroupName(code, names[code] || names[code.toUpperCase()]) };
      groupOrder.push(code);
    }
    if (asOf === 0 || period <= asOf) {
      groups[code].budget += amount;
      groups[code].actual += actual;
    }

    const glNum = String(line.glNum || "").trim();
    const key = glNum.toLowerCase() + "|" + code.toLowerCase();
    if (!accounts[key]) {
      accounts[key] = { glNum: glNum, glDesc: String(line.glDesc || "").trim(), groupCode: code, budget: 0, actual: 0 };
      accountOrder.push(key);
    }
    if (line.glDesc && !accounts[key].glDesc) accounts[key].glDesc = String(line.glDesc).trim();
    if (asOf === 0 || period <= asOf) {
      accounts[key].budget += amount;
      accounts[key].actual += actual;
    }
  }

  let annualBudget = 0;
  const monthRows: BudgetDashMonth[] = [];
  for (let p = 0; p < 12; p++) {
    const slot = months[p];
    const budget = cents(slot.budget);
    annualBudget += budget;
    const open = asOf > 0 && p + 1 <= asOf;
    monthRows.push({
      period: p + 1,
      label: slot.label || MONTHS[p],
      budget: budget,
      actual: open ? cents(slot.actual) : null,
      variance: open ? cents(slot.actual - slot.budget) : null,
    });
  }
  annualBudget = cents(annualBudget);

  let ytdBudget = 0;
  let ytdActual = 0;
  if (asOf > 0) {
    for (let p = 0; p < asOf; p++) {
      ytdBudget += monthRows[p].budget;
      ytdActual += monthRows[p].actual || 0;
    }
    ytdBudget = cents(ytdBudget);
    ytdActual = cents(ytdActual);
  }

  const compare = asOf > 0;
  const variance = compare ? cents(ytdActual - ytdBudget) : null;
  const groupRows: BudgetDashGroup[] = groupOrder.map(function (code) {
    const row = groups[code];
    const budget = cents(row.budget);
    const actual = compare ? cents(row.actual) : null;
    const delta = compare ? cents((actual || 0) - budget) : null;
    return {
      code: code,
      name: row.name,
      budget: budget,
      actual: actual,
      variance: delta,
      variancePct: delta == null ? null : variancePct(delta, budget),
    };
  });
  groupRows.sort(function (a, b) {
    return Math.abs(b.budget) - Math.abs(a.budget);
  });

  const accountRows: BudgetDashAccount[] = accountOrder.map(function (key) {
    const row = accounts[key];
    const budget = cents(row.budget);
    const actual = compare ? cents(row.actual) : null;
    const delta = compare ? cents((actual || 0) - budget) : null;
    return {
      glNum: row.glNum,
      glDesc: row.glDesc,
      groupCode: row.groupCode,
      groupName: budgetGroupName(row.groupCode, names[row.groupCode] || names[row.groupCode.toUpperCase()]),
      budget: budget,
      actual: actual,
      variance: delta,
      variancePct: delta == null ? null : variancePct(delta, budget),
    };
  });
  accountRows.sort(function (a, b) {
    const aRank = compare && a.variance != null ? Math.abs(a.variance) : Math.abs(a.budget);
    const bRank = compare && b.variance != null ? Math.abs(b.variance) : Math.abs(b.budget);
    return bRank - aRank;
  });

  const filledMonths = monthRows.filter(function (row) {
    return Math.abs(row.budget) > 0.004;
  }).length;

  return {
    asOfPeriod: asOf,
    windowLabel: budgetWindowLabel(asOf),
    hasActuals: hasActuals,
    annualBudget: annualBudget,
    monthlyBudget: cents(annualBudget / (filledMonths || 12)),
    ytdBudget: compare ? ytdBudget : annualBudget,
    ytdActual: compare ? ytdActual : null,
    variance: variance,
    variancePct: variance == null ? null : variancePct(variance, compare ? ytdBudget : annualBudget),
    accountCount: accountRows.length,
    lineCount: lineCount,
    months: monthRows,
    groups: groupRows,
    accounts: accountRows,
  };
}
