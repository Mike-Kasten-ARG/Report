/**
 * Formatted P&L / balance sheet from nte_glb periods.
 * Default layout maps Inform groups to statement lines. Tenants can override
 * group and account → line. Do not invent Neon GL columns.
 *
 * This lane: statement columns + $/% variance (CM / YTD / PY / budget / vs PY / vs budget).
 *
 * Coder 1 period contract: import parseReportingPeriodQuery /
 * catalogReportingPeriods / resolveReportingPeriod from
 * app/lib/financial-reporting (see glStatementPeriod.ts). Do not add selector
 * UI or loadFinancialReportingPackage here.
 *
 * Coder 3 owns Statement UI chrome + saved layouts builder — do not expand
 * mapping/layout store from this file.
 *
 * Coder 4 owns consolidated vs branch chrome/filters. Reuse STATEMENT_MONEY_COLUMNS.
 */

import {
  classifyStatementBooksVariance,
  glBooksStatusLabel,
  glBooksVariance,
  moneyToCents,
  type DollarReconStatus,
} from "./importDollarRecon";
import { latestActualsFiscalPeriod } from "./glAsOf";
import {
  fiscalYearNum,
  isGlCatchAllGroup,
  monthLabel,
  naturalBalance,
  type GlPeriod,
} from "./glLib";
import { periodizeBudgetLines } from "./glBudget/allocate";
import { GL_INSUFFICIENT_DATA, PL_INCOME_SUMMARY_UNAVAILABLE } from "./glCopy";
import { fmtAcct, fmtPct } from "./glFormat";
import {
  fiscalSlotKey,
  last12FiscalSlots,
  missingPriorBanner,
  missingPriorFiscalSlots,
  parsePlColumnLayout,
  periodInSlots,
  PL_TRAILING_COLUMNS,
  resolvePlShowBudgets,
  type FiscalSlot,
  type PlColumnLayoutId,
} from "./glStatementColumns";
import { defaultStatementScope, type StatementScope } from "./glStatementScope";

export type StatementKind = "pl" | "bs";

export type StatementLineKind = "header" | "line" | "subtotal" | "total" | "spacer";

export type StatementLayoutLine = {
  id: string;
  label: string;
  kind: StatementLineKind;
  sectionId: string;
  indent: number;
  groupCodes?: string[];
  sumIds?: string[];
  sign?: 1 | -1;
  /** Presentation only. Hidden lines still roll into subtotals. */
  hidden?: boolean;
};

export type StatementLayoutSection = {
  id: string;
  label: string;
};

export type StatementLayout = {
  kind: StatementKind | "cf";
  name: string;
  sections: StatementLayoutSection[];
  lines: StatementLayoutLine[];
};

export type StatementMapping = {
  groups: Record<string, string>;
  accounts: Record<string, string>;
};

export type StatementMoney = {
  current: number;
  ytd: number;
  priorYear: number;
  /** YTD budget through the as-of period. Null when no budget is in play. */
  budget: number | null;
  /** YTD vs prior-year YTD (same span). */
  variance: number;
  variancePct: number | null;
  /** YTD vs YTD budget. Null when budget is not in play. */
  vsBudget: number | null;
  vsBudgetPct: number | null;
  /**
   * P&L: rolling 12 fiscal periods ending at the as-of period.
   * Balance-sheet (useBal) rows: the as-of ending balance, not a 12-period sum.
   * Always computed; shown only on the P&L trailing layout.
   */
  last12: number;
};

export type StatementColumnTie = {
  netIncome: number;
  incomeSummary: number | null;
  difference: number | null;
};

export type StatementColumnTies = {
  current: StatementColumnTie;
  ytd: StatementColumnTie;
  priorYear: StatementColumnTie;
  last12: StatementColumnTie;
};

/** Coder 1 FINANCIAL_REPORT_COLUMNS ids plus this lane's budget / vs-budget pair. */
export type StatementColumnId = keyof StatementMoney;

export type StatementMoneyColumn = {
  /** Same as Coder 1 FinancialReportColumn.id when the column exists there. */
  id: StatementColumnId;
  key: StatementColumnId;
  label: string;
  pdfLabel: string;
  format: "money" | "pct";
};

/**
 * Column hook stacked on Coder 1's current/YTD/priorYear/variance/variancePct.
 * Adds budget + vsBudget $/%. Coder 3/4 should render these instead of a second header.
 */
export const STATEMENT_MONEY_COLUMNS: StatementMoneyColumn[] = [
  { id: "current", key: "current", label: "Actual", pdfLabel: "Current", format: "money" },
  { id: "ytd", key: "ytd", label: "Actual YTD", pdfLabel: "YTD", format: "money" },
  { id: "priorYear", key: "priorYear", label: "Prior year", pdfLabel: "Prior yr", format: "money" },
  { id: "budget", key: "budget", label: "Budget", pdfLabel: "Budget", format: "money" },
  { id: "variance", key: "variance", label: "vs Prior year", pdfLabel: "vs PY", format: "money" },
  { id: "variancePct", key: "variancePct", label: "vs Prior year %", pdfLabel: "vs PY%", format: "pct" },
  { id: "vsBudget", key: "vsBudget", label: "Var $", pdfLabel: "vs Bud", format: "money" },
  { id: "vsBudgetPct", key: "vsBudgetPct", label: "Var %", pdfLabel: "vs Bud%", format: "pct" },
];

export {
  last12FiscalSlots,
  parsePlColumnLayout,
  parsePlShowBudgets,
  resolvePlShowBudgets,
  isStatementBudgetColumnKey,
  PL_COLUMN_LAYOUT_STANDARD,
  PL_COLUMN_LAYOUT_TRAILING,
  PL_TRAILING_COLUMNS,
  columnFiscalSlots,
  filterDrillMonths,
  isPlTrailingLayout,
  shouldShowMissingPriorBanner,
} from "./glStatementColumns";
export type { FiscalSlot, PlBudgetMode, PlColumnLayoutId } from "./glStatementColumns";

const STATEMENT_BUDGET_COLUMNS: StatementMoneyColumn[] = STATEMENT_MONEY_COLUMNS.filter(function (col) {
  return col.key === "budget" || col.key === "vsBudget" || col.key === "vsBudgetPct";
});

const STATEMENT_MONEY_COLUMNS_NO_BUDGET: StatementMoneyColumn[] = STATEMENT_MONEY_COLUMNS.filter(function (col) {
  return col.key !== "budget" && col.key !== "vsBudget" && col.key !== "vsBudgetPct";
});

const PL_TRAILING_COLUMNS_WITH_BUDGET: StatementMoneyColumn[] = PL_TRAILING_COLUMNS.concat(STATEMENT_BUDGET_COLUMNS);

/** Default standard columns, or Month / YTD / Prior YTD / Last 12 on P&L trailing. */
export function statementColumnsFor(built?: {
  kind?: StatementKind;
  columnLayout?: PlColumnLayoutId | string | null;
  showBudgets?: boolean | null;
}): StatementMoneyColumn[] {
  const trailing = !!(built && built.kind === "pl" && parsePlColumnLayout(built.columnLayout) === "trailing");
  const withBudgets = resolvePlShowBudgets({
    kind: built ? built.kind : undefined,
    columnLayout: built ? built.columnLayout : undefined,
    showBudgets: built ? built.showBudgets : undefined,
  });
  if (trailing) return withBudgets ? PL_TRAILING_COLUMNS_WITH_BUDGET : PL_TRAILING_COLUMNS;
  return withBudgets ? STATEMENT_MONEY_COLUMNS : STATEMENT_MONEY_COLUMNS_NO_BUDGET;
}

/** Focused P&L compare: Actual / Budget / Var$ / Var%. Reuses the #285 keys + fmt layer. */
export const PL_ACTUAL_BUDGET_COLUMNS: StatementMoneyColumn[] = [
  { id: "ytd", key: "ytd", label: "Actual", pdfLabel: "Actual", format: "money" },
  { id: "budget", key: "budget", label: "Budget", pdfLabel: "Budget", format: "money" },
  { id: "vsBudget", key: "vsBudget", label: "Var $", pdfLabel: "Var $", format: "money" },
  { id: "vsBudgetPct", key: "vsBudgetPct", label: "Var %", pdfLabel: "Var %", format: "pct" },
];

export type StatementBudgetLine = {
  glNum: string;
  groupCode: string;
  /** Fiscal period 1-12. 0 / omitted / grain=annual is spread across the year. */
  period: number;
  amount: number;
  grain?: "annual" | "period";
};

export type StatementBudgetState = "ok" | "empty" | "insufficient";

export type StatementBudgetMeta = {
  id: string | null;
  name: string | null;
  state: StatementBudgetState;
  message: string;
  allocated: boolean;
  /** Combined only: tenant tags with no matching FY budget. */
  missingBudgetTenants?: string[];
  missingBudgetBanner?: string | null;
  /** Combined + explicit budget: actuals are the owner tenant only (M6). */
  ownerOnly?: boolean;
  ownerTag?: string | null;
};

/** Combined only: default catalog, or union of saved layouts by group code. */
export type StatementLayoutSource = "default" | "union" | "saved";

export type StatementAccountRow = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  lineId: string;
  money: StatementMoney;
};

export type StatementLineRow = {
  id: string;
  label: string;
  kind: StatementLineKind;
  sectionId: string;
  indent: number;
  money: StatementMoney;
  accountCount: number;
};

export type StatementRecon = {
  status: DollarReconStatus;
  label: string;
  note: string;
  netIncome: number;
  /** Null when Income Summary is absent — never a fake $0 compare. */
  incomeSummary: number | null;
  difference: number | null;
  differencePct: number | null;
  /**
   * P&L: true when an Income Summary (IS catch-all) account exists at the as-of
   * period, including a legitimate $0 balance. False means the account is
   * absent — do not render net income vs $0.00 / 0.0%.
   */
  incomeSummaryAvailable: boolean;
};

export type StatementAsOf = {
  year: number;
  period: number;
  label: string;
  explicit: boolean;
  availableYears: number[];
  availablePeriods: number[];
};

export type BuiltStatement = {
  kind: StatementKind;
  title: string;
  asOf: StatementAsOf;
  layoutName: string;
  savedLayout: boolean;
  layoutSource?: StatementLayoutSource;
  budget: StatementBudgetMeta;
  sections: StatementLayoutSection[];
  lines: StatementLineRow[];
  accounts: StatementAccountRow[];
  recon: StatementRecon;
  unmappedGroups: string[];
  reconcilingGroups: string[];
  scope: StatementScope;
  isMaster?: boolean;
  /** Default "standard" keeps the existing column set. */
  columnLayout?: PlColumnLayoutId;
  /** P&L With budgets / Without budgets. Trailing defaults off; standard defaults on. */
  showBudgets?: boolean;
  /**
   * Leftover Income Summary math when catch-all IS rows are present on the
   * builder input. The real loader drops those copies (dedupeGlBalanceRows),
   * so these ties are not performed on the live path — same as recon.
   */
  columnTies?: StatementColumnTies;
  /** Set only on P&L trailing. Null/absent on standard, Balance Sheet, and Cash Flow. */
  missingPriorPeriods?: boolean;
  missingPriorBanner?: string | null;
};

function normGroup(code: string) {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function emptyMoney(): StatementMoney {
  return {
    current: 0,
    ytd: 0,
    priorYear: 0,
    budget: null,
    variance: 0,
    variancePct: null,
    vsBudget: null,
    vsBudgetPct: null,
    last12: 0,
  };
}

function ratioVariance(actual: number, baseline: number): { delta: number; pct: number | null } {
  const delta = actual - baseline;
  const pct = baseline === 0 ? (actual === 0 ? 0 : null) : delta / Math.abs(baseline);
  return { delta: delta, pct: pct };
}

function addNullable(a: number | null, b: number | null, sign: number): number | null {
  if (a == null && b == null) return null;
  return (a || 0) + (b || 0) * sign;
}

export function finishMoney(
  current: number,
  ytd: number,
  priorYear: number,
  budget: number | null = null,
  last12 = 0
): StatementMoney {
  const vsPrior = ratioVariance(ytd, priorYear);
  const vsBudget = budget == null ? null : ratioVariance(ytd, budget);
  return {
    current: current,
    ytd: ytd,
    priorYear: priorYear,
    budget: budget,
    variance: vsPrior.delta,
    variancePct: vsPrior.pct,
    vsBudget: vsBudget ? vsBudget.delta : null,
    vsBudgetPct: vsBudget ? vsBudget.pct : null,
    last12: last12,
  };
}

function addMoney(a: StatementMoney, b: StatementMoney, sign: number): StatementMoney {
  return finishMoney(
    a.current + b.current * sign,
    a.ytd + b.ytd * sign,
    a.priorYear + b.priorYear * sign,
    addNullable(a.budget, b.budget, sign),
    (a.last12 || 0) + (b.last12 || 0) * sign
  );
}

export function statementColumnValue(money: StatementMoney, key: keyof StatementMoney): number | null {
  const value = money[key];
  return value == null ? null : value;
}

/** Money columns (including vs Prior year and Var $) drill. Percents stay display-only. */
export function statementColumnDrills(col: StatementMoneyColumn): boolean {
  return col.format === "money";
}

/** Coder 3 #291 may pass version/scope. This lane only selects which header to allocate against. */
export type StatementBudgetPick = {
  budgetId?: string | null;
  versionKind?: string | null;
  scopeKind?: string | null;
  branch?: string | null;
  dept?: string | null;
  account?: string | null;
};

function budgetPickField(row: Record<string, unknown>, keys: string[]) {
  for (let i = 0; i < keys.length; i++) {
    if (row[keys[i]] != null && String(row[keys[i]]).trim()) return String(row[keys[i]]).trim();
  }
  const scope = row.scope as Record<string, unknown> | undefined;
  if (scope) {
    for (let i = 0; i < keys.length; i++) {
      if (scope[keys[i]] != null && String(scope[keys[i]]).trim()) return String(scope[keys[i]]).trim();
    }
  }
  return "";
}

export function parseStatementBudgetPick(searchParams: URLSearchParams): StatementBudgetPick {
  return {
    budgetId: String(searchParams.get("budgetId") || searchParams.get("budget") || "").trim() || null,
    versionKind: String(searchParams.get("versionKind") || searchParams.get("version") || "").trim() || null,
    scopeKind: String(searchParams.get("scopeKind") || searchParams.get("scope") || "").trim() || null,
    branch: String(searchParams.get("branch") || "").trim() || null,
    dept: String(searchParams.get("dept") || "").trim() || null,
    account: String(searchParams.get("account") || "").trim() || null,
  };
}

export function pickStatementBudget<T extends { id: string; fiscalYear: string; status: string; updatedAt?: string | null }>(
  budgets: T[],
  fiscalYear: number,
  budgetId?: string | null | StatementBudgetPick
): T | null {
  const pick: StatementBudgetPick =
    budgetId && typeof budgetId === "object" ? budgetId : { budgetId: budgetId as string | null };
  if (pick.budgetId) {
    for (let i = 0; i < budgets.length; i++) {
      if (budgets[i].id === pick.budgetId) return budgets[i];
    }
  }
  const matches: T[] = [];
  for (let i = 0; i < budgets.length; i++) {
    if (fiscalYearNum(budgets[i].fiscalYear) === fiscalYear) matches.push(budgets[i]);
  }
  if (!matches.length) return null;
  const filtered: T[] = [];
  for (let i = 0; i < matches.length; i++) {
    const row = matches[i] as T & Record<string, unknown>;
    if (pick.versionKind && budgetPickField(row, ["versionKind", "version_kind"]) !== String(pick.versionKind)) continue;
    if (pick.scopeKind && budgetPickField(row, ["kind", "scopeKind", "scope_kind"]) !== String(pick.scopeKind)) continue;
    if (pick.branch && pick.branch !== "all" && budgetPickField(row, ["branch", "scopeBranch", "scope_branch"]) !== String(pick.branch)) continue;
    if (pick.dept && budgetPickField(row, ["dept", "scopeDept", "scope_dept", "groupCode"]) !== String(pick.dept)) continue;
    if (pick.account && budgetPickField(row, ["account", "scopeAccount", "scope_account", "glNum"]) !== String(pick.account)) continue;
    filtered.push(matches[i]);
  }
  const scoped = filtered.length ? filtered : matches;
  const active: T[] = [];
  for (let i = 0; i < scoped.length; i++) {
    if (String(scoped[i].status || "").toLowerCase() === "active") active.push(scoped[i]);
  }
  const pool = active.length ? active : scoped;
  pool.sort(function (a, b) {
    return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  });
  return pool[0] || null;
}

function line(def: Omit<StatementLayoutLine, "kind" | "indent"> & { indent?: number }): StatementLayoutLine {
  return {
    kind: "line",
    indent: def.indent == null ? 1 : def.indent,
    id: def.id,
    label: def.label,
    sectionId: def.sectionId,
    groupCodes: def.groupCodes,
    sumIds: def.sumIds,
    sign: def.sign,
  };
}

function header(id: string, label: string, sectionId: string): StatementLayoutLine {
  return { id: id, label: label, kind: "header", sectionId: sectionId, indent: 0 };
}

function subtotal(id: string, label: string, sectionId: string, sumIds: string[], indent = 0): StatementLayoutLine {
  return { id: id, label: label, kind: "subtotal", sectionId: sectionId, indent: indent, sumIds: sumIds };
}

function total(id: string, label: string, sectionId: string, sumIds: string[]): StatementLayoutLine {
  return { id: id, label: label, kind: "total", sectionId: sectionId, indent: 0, sumIds: sumIds };
}

/** P&L Reconciling items — same array the default layout uses. Cash flow NI must import this. */
export const PL_EXCLUDE_NI_GROUP_CODES: string[] = ["OTHCOGS"];

export function isPlExcludeNiGroup(groupCode: string): boolean {
  const g = normGroup(groupCode);
  if (!g) return false;
  for (let i = 0; i < PL_EXCLUDE_NI_GROUP_CODES.length; i++) {
    if (normGroup(PL_EXCLUDE_NI_GROUP_CODES[i]) === g) return true;
  }
  return false;
}

export function defaultPlLayout(): StatementLayout {
  return {
    kind: "pl",
    name: "Ask Mike P&L",
    sections: [
      { id: "revenue", label: "Revenue" },
      { id: "cos", label: "Cost of sales" },
      { id: "opex", label: "Operating expenses" },
      { id: "other", label: "Other" },
      { id: "net", label: "Net income" },
    ],
    lines: [
      header("rev-h", "Revenue", "revenue"),
      line({ id: "sales-product", label: "Product sales", sectionId: "revenue", groupCodes: ["PSI", "REV", "SALES"] }),
      line({ id: "sales-other", label: "Other sales", sectionId: "revenue", groupCodes: ["SHI", "SFI"] }),
      line({ id: "discounts", label: "Discounts", sectionId: "revenue", groupCodes: ["DISC"] }),
      line({ id: "other-income", label: "Other income", sectionId: "revenue", groupCodes: ["OI", "OIE", "INC"] }),
      line({ id: "rebates", label: "Vendor rebates / credits", sectionId: "revenue", groupCodes: ["VEREBATE", "PCGD"] }),
      subtotal("net-sales", "Net sales", "revenue", [
        "sales-product",
        "sales-other",
        "discounts",
        "other-income",
        "rebates",
      ]),
      header("cos-h", "Cost of sales", "cos"),
      line({ id: "cogs", label: "Cost of goods", sectionId: "cos", groupCodes: ["COS", "COGS", "CGS"] }),
      line({ id: "freight-in", label: "Freight in", sectionId: "cos", groupCodes: ["FRTIN"] }),
      line({ id: "freight-out", label: "Freight out", sectionId: "cos", groupCodes: ["FRTOUT", "FREIGHT"] }),
      line({ id: "shrink", label: "Inventory shrink", sectionId: "cos", groupCodes: ["INV SHR", "INV-SHR"] }),
      subtotal("total-cos", "Total cost of sales", "cos", ["cogs", "freight-in", "freight-out", "shrink"]),
      subtotal("gross-profit", "Gross profit", "cos", ["net-sales", "neg-cos"]),
      header("opex-h", "Operating expenses", "opex"),
      line({ id: "payroll", label: "Payroll", sectionId: "opex", groupCodes: ["PAYROLL", "LABEXP", "PERS"] }),
      line({
        id: "occupancy",
        label: "Occupancy",
        sectionId: "opex",
        groupCodes: ["RENT", "UTIL", "LEASE", "OFF MAINT", "REP MAINT"],
      }),
      line({
        id: "selling",
        label: "Selling",
        sectionId: "opex",
        groupCodes: ["ADVEXP", "PROFEE", "TR/AU/FU", "TR & ENT", "MEALS", "AUTO", "TOOLS", "ENG FEE", "VEHEXP", "MARKET"],
      }),
      line({
        id: "ga",
        label: "General & administrative",
        sectionId: "opex",
        groupCodes: [
          "OFFICE", "INS", "INSUR", "TECH", "TELE", "TAXES", "TAXES", "PROP TAX", "BANKCCFEE",
          "CHARITY", "DONAT", "DUES", "LIC", "GAE", "OTHER OPE", "WCC", "WHEXP", "BAD DEBT",
          "PROF", "BANKCCFEE", "TAX", "OPE", "OE",
        ],
      }),
      line({ id: "other-opex", label: "Other operating", sectionId: "opex", groupCodes: [] }),
      subtotal("total-opex", "Total operating expenses", "opex", ["payroll", "occupancy", "selling", "ga", "other-opex"]),
      line({ id: "other-pl", label: "Other P&L", sectionId: "other", groupCodes: [] }),
      line({
        id: "exclude-ni",
        label: "Reconciling items",
        sectionId: "other",
        groupCodes: PL_EXCLUDE_NI_GROUP_CODES,
      }),
      total("net-income", "Net income", "net", ["gross-profit", "neg-opex", "other-pl"]),
    ],
  };
}

export function defaultBsLayout(): StatementLayout {
  return {
    kind: "bs",
    name: "Ask Mike Balance Sheet",
    sections: [
      { id: "ca", label: "Current assets" },
      { id: "nca", label: "Fixed and other assets" },
      { id: "cl", label: "Current liabilities" },
      { id: "ncl", label: "Long-term liabilities" },
      { id: "eq", label: "Equity" },
      { id: "tie", label: "Totals" },
    ],
    lines: [
      header("ca-h", "Current assets", "ca"),
      line({ id: "cash", label: "Cash", sectionId: "ca", groupCodes: ["B CASH", "CASH", "BANK"] }),
      line({ id: "undep", label: "Undeposited funds", sectionId: "ca", groupCodes: ["B UNDEP"] }),
      line({ id: "ar", label: "Accounts receivable", sectionId: "ca", groupCodes: ["B AR", "AR", "CC"] }),
      line({ id: "inv", label: "Inventory", sectionId: "ca", groupCodes: ["B INV", "INV", "INVENTORY"] }),
      line({
        id: "oca",
        label: "Other current assets",
        sectionId: "ca",
        groupCodes: ["B OCA", "OCA", "B MKT", "MKT", "B PPD EXP", "OTHCURRAST", "CURASTS"],
      }),
      subtotal("total-ca", "Total current assets", "ca", ["cash", "undep", "ar", "inv", "oca"]),
      header("nca-h", "Fixed and other assets", "nca"),
      line({ id: "ppe", label: "Property & equipment", sectionId: "nca", groupCodes: ["B PPE", "PPE", "FIXAST", "FIXASTS"] }),
      line({ id: "othast", label: "Other assets", sectionId: "nca", groupCodes: ["B OTHAST", "OTHAST", "OA", "OTHASTS"] }),
      subtotal("total-nca", "Total other assets", "nca", ["ppe", "othast"]),
      total("total-assets", "Total assets", "tie", ["total-ca", "total-nca"]),
      header("cl-h", "Current liabilities", "cl"),
      line({ id: "ap", label: "Accounts payable", sectionId: "cl", groupCodes: ["B AP", "AP"] }),
      line({ id: "ccp", label: "Credit cards", sectionId: "cl", groupCodes: ["B CCP", "CCP"] }),
      line({ id: "custdep", label: "Customer deposits", sectionId: "cl", groupCodes: ["B CUSTDEP", "CUSTDEP"] }),
      line({ id: "prliab", label: "Payroll liabilities", sectionId: "cl", groupCodes: ["B PRLIAB", "PRLIAB"] }),
      line({ id: "taxpay", label: "Taxes payable", sectionId: "cl", groupCodes: ["B TAXPAY", "TAXPAY", "SALES TAX"] }),
      line({ id: "accrexp", label: "Accrued expenses", sectionId: "cl", groupCodes: ["B ACCREXP", "ACCREXP"] }),
      line({ id: "rentpay", label: "Rent payable", sectionId: "cl", groupCodes: ["B RENTPAY", "RENTPAY"] }),
      line({ id: "othliab", label: "Other current liabilities", sectionId: "cl", groupCodes: ["B OTHCURLI", "OTHCURLI", "OTHCURLIA", "CURLIA"] }),
      subtotal("total-cl", "Total current liabilities", "cl", [
        "ap", "ccp", "custdep", "prliab", "taxpay", "accrexp", "rentpay", "othliab",
      ]),
      header("ncl-h", "Long-term liabilities", "ncl"),
      line({ id: "np", label: "Notes / debt", sectionId: "ncl", groupCodes: ["B NP", "NP", "B STDEBT", "STDEBT"] }),
      line({ id: "other-liab", label: "Other liabilities", sectionId: "ncl", groupCodes: ["LTLIA"] }),
      subtotal("total-ncl", "Total long-term liabilities", "ncl", ["np", "other-liab"]),
      total("total-liab", "Total liabilities", "tie", ["total-cl", "total-ncl"]),
      header("eq-h", "Equity", "eq"),
      line({ id: "opbaleq", label: "Opening / paid-in equity", sectionId: "eq", groupCodes: ["B OPBALEQ", "OPBALEQ", "B ADDPIC", "ADDPIC", "EQUITY", "SE"] }),
      line({ id: "re", label: "Retained earnings", sectionId: "eq", groupCodes: ["B RE", "RE"] }),
      line({ id: "income-summary", label: "Income summary", sectionId: "eq", groupCodes: ["IS"] }),
      line({ id: "current-year-ni", label: "Current-year net income", sectionId: "eq", groupCodes: [] }),
      line({
        id: "draws",
        label: "Owner draws / distributions",
        sectionId: "eq",
        groupCodes: ["B OWNDRW", "OWNDRW", "B DISTRIB", "DISTRIB"],
        sign: -1,
      }),
      line({ id: "other-eq", label: "Other equity", sectionId: "eq", groupCodes: [] }),
      subtotal("total-eq", "Total equity", "eq", ["opbaleq", "re", "income-summary", "current-year-ni", "draws", "other-eq"]),
      total("total-l-and-e", "Total liabilities & equity", "tie", ["total-liab", "total-eq"]),
    ],
  };
}

export function defaultLayoutFor(kind: StatementKind): StatementLayout {
  return kind === "bs" ? defaultBsLayout() : defaultPlLayout();
}

export function emptyMapping(): StatementMapping {
  return { groups: {}, accounts: {} };
}

export function parseStatementKind(value: unknown): StatementKind {
  const t = String(value || "").trim().toLowerCase();
  if (t === "bs" || t === "balance" || t === "balance-sheet" || t === "balance sheet") return "bs";
  return "pl";
}

export function periodYear(row: GlPeriod) {
  const fy = fiscalYearNum(row.fiscalYear);
  if (fy) return fy;
  if (row.endDate && row.endDate.length >= 4) return parseInt(row.endDate.slice(0, 4), 10) || 0;
  return 0;
}

export function latestActivePeriod(periods: GlPeriod[], year: number, now?: Date): number {
  return latestActualsFiscalPeriod(periods, year, now) || 12;
}

function uniqueYears(periods: GlPeriod[]) {
  const years: number[] = [];
  for (let i = 0; i < periods.length; i++) {
    const y = periodYear(periods[i]);
    if (y && years.indexOf(y) < 0) years.push(y);
  }
  years.sort(function (a, b) {
    return a - b;
  });
  return years;
}

function toDateAsOfLabel(year: number, period: number, periods: GlPeriod[]) {
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    if (periodYear(row) !== year || row.period !== period || !row.endDate) continue;
    const named = monthLabel(row.endDate);
    if (named) return named + " (to date)";
  }
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return (months[period - 1] || "P" + String(period).padStart(2, "0")) + " " + year + " (to date)";
}

export function resolveStatementAsOf(
  periods: GlPeriod[],
  year: number | null,
  month: number | null,
  now?: Date
): StatementAsOf {
  const years = uniqueYears(periods);
  let latestY = 0;
  for (let i = 0; i < years.length; i++) if (years[i] > latestY) latestY = years[i];
  const asYear = year || latestY;
  const explicit = month != null && month >= 1 && month <= 12;
  const asPeriod = explicit ? month : latestActivePeriod(periods, asYear, now);
  const periodBit = "P" + String(asPeriod).padStart(2, "0");
  return {
    year: asYear,
    period: asPeriod,
    explicit: explicit,
    availableYears: years.length ? years : asYear ? [asYear] : [],
    availablePeriods: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    label: explicit ? "FY " + asYear + " " + periodBit : toDateAsOfLabel(asYear, asPeriod, periods),
  };
}

export function defaultLineIdForGroup(kind: StatementKind, groupCode: string): string {
  const g = normGroup(groupCode);
  const layout = defaultLayoutFor(kind);
  for (let i = 0; i < layout.lines.length; i++) {
    const codes = layout.lines[i].groupCodes || [];
    for (let c = 0; c < codes.length; c++) {
      if (normGroup(codes[c]) === g) return layout.lines[i].id;
    }
  }
  return kind === "bs" ? "other-eq" : "other-pl";
}

function catchAllId(kind: StatementKind, statement: string, groupCode: string) {
  if (kind === "pl") {
    if (statement === "BS") return "";
    return naturalBalance(groupCode, statement) === "credit" ? "other-pl" : "other-opex";
  }
  return statement === "BS" ? "other-eq" : "";
}

export function plLineNiSign(lineId: string): 1 | -1 | 0 {
  const id = String(lineId || "");
  if (id === "exclude-ni") return 0;
  const expense = [
    "cogs",
    "freight-in",
    "freight-out",
    "shrink",
    "payroll",
    "occupancy",
    "selling",
    "ga",
    "other-opex",
  ];
  if (expense.indexOf(id) >= 0) return -1;
  return 1;
}

export function resolveLineId(
  kind: StatementKind,
  groupCode: string,
  glNum: string,
  statement: string,
  mapping: StatementMapping
): string {
  const acct = String(glNum || "").trim();
  if (acct && mapping.accounts[acct]) return mapping.accounts[acct];
  const g = normGroup(groupCode);
  if (g && mapping.groups[g]) return mapping.groups[g];
  const mapped = defaultLineIdForGroup(kind, groupCode);
  if (mapped !== "other-pl" && mapped !== "other-eq") return mapped;
  return catchAllId(kind, statement, groupCode);
}

type AccKey = string;

function accountKey(glNum: string, groupCode: string) {
  return String(glNum || "").trim() + "|" + normGroup(groupCode);
}

function storedEndBal(row: GlPeriod) {
  return naturalBalance(row.groupCode, row.statement) === "credit" ? -row.endBal : row.endBal;
}

type StatementAcc = StatementAccountRow & {
  cur: number;
  ytd: number;
  py: number;
  last12: number;
  budgetCur: number;
  budgetYtd: number | null;
};

function emptyAcc(partial: {
  glNum: string;
  glDesc: string;
  groupCode: string;
  lineId: string;
}): StatementAcc {
  return {
    glNum: partial.glNum,
    glDesc: partial.glDesc,
    groupCode: partial.groupCode,
    lineId: partial.lineId,
    money: emptyMoney(),
    cur: 0,
    ytd: 0,
    py: 0,
    last12: 0,
    budgetCur: 0,
    budgetYtd: null,
  };
}

function addBudgetAmount(row: StatementAcc, amount: number, current: boolean, ytd: boolean) {
  if (current) row.budgetCur += amount;
  if (ytd) row.budgetYtd = (row.budgetYtd || 0) + amount;
}

function emptyBudgetMeta(): StatementBudgetMeta {
  return {
    id: null,
    name: null,
    state: "empty",
    message: GL_INSUFFICIENT_DATA,
    allocated: false,
  };
}

function finishBudgetMeta(
  opts: { budgetId?: string | null; budgetName?: string | null; budgetLines?: StatementBudgetLine[] },
  periodized: { lines: { period: number; amount: number }[]; allocated: boolean; insufficient: boolean; reason: string }
): StatementBudgetMeta {
  const id = opts.budgetId || null;
  const name = opts.budgetName || null;
  const named = !!(id || name);
  if (periodized.lines.length) {
    return {
      id: id,
      name: name,
      state: "ok",
      message: periodized.allocated
        ? "Annual budget spread evenly across fiscal periods P01–P12. Remainder cents land on P12."
        : "",
      allocated: periodized.allocated,
    };
  }
  if (named || periodized.insufficient) {
    return {
      id: id,
      name: name,
      state: "insufficient",
      message: GL_INSUFFICIENT_DATA,
      allocated: false,
    };
  }
  return emptyBudgetMeta();
}

/**
 * Map tenant budget lines onto the same statement lines as actuals.
 * Annual rows are spread onto fiscal P01–P12 first (Coder 2 allocate).
 * P&L: period amount for current; sum of periods ≤ as-of for YTD.
 * BS: as-of period amount is both current and YTD (same as actual end bals).
 */
function applyBudgetLines(
  kind: StatementKind,
  asOf: StatementAsOf,
  mapping: StatementMapping,
  budgetLines: Array<{ glNum: string; groupCode: string; period: number; amount: number }>,
  acc: Record<AccKey, StatementAcc>
) {
  for (let i = 0; i < budgetLines.length; i++) {
    const line = budgetLines[i];
    if (!line.period || line.period > asOf.period) continue;
    const statement = kind === "bs" ? "BS" : "IS";
    const lineId = resolveLineId(kind, line.groupCode, line.glNum, statement, mapping);
    if (!lineId) continue;
    const key = accountKey(line.glNum || "budget:" + line.groupCode, line.groupCode);
    if (!acc[key]) {
      acc[key] = emptyAcc({
        glNum: line.glNum || "",
        glDesc: line.glNum ? line.glNum : line.groupCode ? "Budget · " + line.groupCode : "Budget",
        groupCode: line.groupCode,
        lineId: lineId,
      });
    }
    const useBal = kind === "bs";
    const isCurrent = line.period === asOf.period;
    const isYtd = useBal ? isCurrent : line.period <= asOf.period;
    addBudgetAmount(acc[key], line.amount, isCurrent, isYtd);
  }
}

export function buildStatement(opts: {
  kind: StatementKind;
  periods: GlPeriod[];
  year: number | null;
  month: number | null;
  mapping?: StatementMapping;
  layout?: StatementLayout;
  layoutName?: string;
  savedLayout?: boolean;
  skipAutoExclude?: boolean;
  reconcilingGroups?: string[];
  scope?: StatementScope;
  budgetLines?: StatementBudgetLine[];
  budgetName?: string | null;
  budgetId?: string | null;
  /** Coder 1 reporting catalog — allocation overlays these fiscal keys when present. */
  catalog?: Array<{ fiscalYear: number; fiscalPeriod: number; key: string }>;
  columnLayout?: PlColumnLayoutId | string | null;
  showBudgets?: boolean | null;
}): BuiltStatement {
  const kind = opts.kind;
  const layout = opts.layout && opts.layout.lines && opts.layout.lines.length ? opts.layout : defaultLayoutFor(kind);
  const mapping = opts.mapping || emptyMapping();
  const asOf = resolveStatementAsOf(opts.periods, opts.year, opts.month);
  const priorYear = asOf.year - 1;
  const columnLayout = parsePlColumnLayout(opts.columnLayout);
  const showBudgets = resolvePlShowBudgets({
    kind: kind,
    columnLayout: columnLayout,
    showBudgets: opts.showBudgets,
  });
  const last12Slots = last12FiscalSlots(asOf.year, asOf.period);

  const acc: Record<AccKey, StatementAcc> = {};
  const unmapped: string[] = [];
  const isEndBal: Record<string, number> = {};
  const slotHasActivity: Record<string, boolean> = {};
  let leftoverIncomeSummaryYtd = 0;
  let incomeSummaryAvailable = false;
  let tbPlYtd = 0;
  let tbPlPrior = 0;

  for (let i = 0; i < opts.periods.length; i++) {
    const row = opts.periods[i];
    const y = periodYear(row);
    const isCurrentYear = y === asOf.year;
    const isPrior = y === priorYear;
    if (!isCurrentYear && !isPrior) continue;
    const slotKey = fiscalSlotKey(y, row.period);
    slotHasActivity[slotKey] = true;
    const inLast12 = periodInSlots(y, row.period, last12Slots);

    const catchAll = isGlCatchAllGroup(row.groupCode);
    if (catchAll && (isCurrentYear || isPrior)) {
      isEndBal[slotKey] = (isEndBal[slotKey] || 0) + row.endBal;
    }
    if (catchAll && isCurrentYear && row.period === asOf.period) {
      leftoverIncomeSummaryYtd += row.endBal;
      incomeSummaryAvailable = true;
    }
    if (catchAll) continue;

    const niSign = plLineNiSign(resolveLineId("pl", row.groupCode, row.glNum, row.statement, mapping));
    if (row.statement !== "BS" && niSign) {
      if (isCurrentYear && row.period <= asOf.period) tbPlYtd += row.amount * niSign;
      if (isPrior && row.period <= asOf.period) tbPlPrior += row.amount * niSign;
    }

    const lineId = resolveLineId(kind, row.groupCode, row.glNum, row.statement, mapping);
    if (!lineId) continue;
    if ((lineId === "other-pl" || lineId === "other-opex" || lineId === "other-eq") && row.groupCode) {
      const g = normGroup(row.groupCode);
      if (unmapped.indexOf(g) < 0) unmapped.push(g);
    }

    const key = accountKey(row.glNum, row.groupCode);
    if (!acc[key]) {
      acc[key] = emptyAcc({
        glNum: row.glNum,
        glDesc: row.glDesc,
        groupCode: row.groupCode,
        lineId: lineId,
      });
    }
    const useBal = kind === "bs" || row.statement === "BS";
    const value = useBal ? row.endBal : row.amount;
    if (isCurrentYear && row.period === asOf.period) acc[key].cur += value;
    if (isCurrentYear && row.period <= asOf.period) {
      if (useBal) {
        if (row.period === asOf.period) acc[key].ytd += value;
      } else {
        acc[key].ytd += value;
      }
    }
    if (isPrior && row.period <= asOf.period) {
      if (useBal) {
        if (row.period === asOf.period) acc[key].py += value;
      } else {
        acc[key].py += value;
      }
    }
    if (inLast12) {
      if (useBal) {
        // Balance-sheet Last 12 is the as-of ending balance, not a rolling sum.
        if (isCurrentYear && row.period === asOf.period) acc[key].last12 += value;
      } else {
        acc[key].last12 += value;
      }
    }
  }

  const periodized = periodizeBudgetLines(opts.budgetLines || [], asOf.year, opts.catalog);
  applyBudgetLines(kind, asOf, mapping, periodized.lines, acc);

  const accounts: StatementAccountRow[] = [];
  const byLine: Record<string, StatementMoney> = {};
  const countByLine: Record<string, number> = {};
  const keys = Object.keys(acc);
  for (let i = 0; i < keys.length; i++) {
    const row = acc[keys[i]];
    row.money = finishMoney(row.cur, row.ytd, row.py, row.budgetYtd, row.last12);
    accounts.push({
      glNum: row.glNum,
      glDesc: row.glDesc,
      groupCode: row.groupCode,
      lineId: row.lineId,
      money: row.money,
    });
    if (!byLine[row.lineId]) byLine[row.lineId] = emptyMoney();
    byLine[row.lineId] = addMoney(byLine[row.lineId], row.money, 1);
    countByLine[row.lineId] = (countByLine[row.lineId] || 0) + 1;
  }

  const computed: Record<string, StatementMoney> = {};
  const lines: StatementLineRow[] = [];
  for (let i = 0; i < layout.lines.length; i++) {
    const def = layout.lines[i];
    let money = emptyMoney();
    if (def.id === "current-year-ni") {
      money = finishMoney(tbPlYtd, tbPlYtd, tbPlPrior, null, tbPlYtd);
    } else if (def.kind === "line") {
      money = byLine[def.id] || emptyMoney();
      if (def.sign === -1) {
        money = finishMoney(
          -money.current,
          -money.ytd,
          -money.priorYear,
          money.budget == null ? null : -money.budget,
          -money.last12
        );
      }
    } else if (def.kind === "subtotal" || def.kind === "total") {
      const ids = def.sumIds || [];
      for (let s = 0; s < ids.length; s++) {
        const id = ids[s];
        if (id === "neg-cos") {
          const cos = computed["total-cos"] || emptyMoney();
          money = addMoney(money, cos, -1);
        } else if (id === "neg-opex") {
          const opex = computed["total-opex"] || emptyMoney();
          money = addMoney(money, opex, -1);
        } else {
          money = addMoney(money, computed[id] || emptyMoney(), 1);
        }
      }
    }
    computed[def.id] = money;
    if (def.hidden) continue;
    lines.push({
      id: def.id,
      label: def.label,
      kind: def.kind,
      sectionId: def.sectionId,
      indent: def.indent,
      money: money,
      accountCount: countByLine[def.id] || 0,
    });
  }

  const leftoverIs = function (year: number, period: number): number | null {
    const key = fiscalSlotKey(year, period);
    if (Object.prototype.hasOwnProperty.call(isEndBal, key)) return isEndBal[key];
    // Period has other GL activity but Income Summary did not unpack (SQL NULL).
    if (slotHasActivity[key]) return null;
    // Period itself is absent — same 0 as missing P&L amounts.
    return 0;
  };
  const leftoverIncomeSummaryPriorYtd = leftoverIs(priorYear, asOf.period);
  const leftoverIncomeSummaryMonth = (function () {
    if (asOf.period <= 1) return leftoverIncomeSummaryYtd;
    const prev = leftoverIs(asOf.year, asOf.period - 1);
    return prev == null ? null : leftoverIncomeSummaryYtd - prev;
  })();
  const leftoverIncomeSummaryLast12 = (function () {
    const priorEnd = leftoverIs(priorYear, 12);
    if (priorEnd == null || leftoverIncomeSummaryPriorYtd == null) return null;
    return leftoverIncomeSummaryYtd + priorEnd - leftoverIncomeSummaryPriorYtd;
  })();
  const recon =
    kind === "bs"
      ? bsRecon(computed["total-assets"], computed["total-l-and-e"], computed["current-year-ni"])
      : plRecon(computed["net-income"], leftoverIncomeSummaryYtd, incomeSummaryAvailable);
  const columnTies =
    kind === "pl"
      ? plColumnTies(
          computed["net-income"],
          leftoverIncomeSummaryMonth,
          leftoverIncomeSummaryYtd,
          leftoverIncomeSummaryPriorYtd,
          leftoverIncomeSummaryLast12,
          incomeSummaryAvailable
        )
      : undefined;
  const presentSlots: FiscalSlot[] = [];
  const seenSlot: Record<string, boolean> = {};
  for (let i = 0; i < opts.periods.length; i++) {
    const row = opts.periods[i];
    const y = periodYear(row);
    if (!y) continue;
    const key = fiscalSlotKey(y, row.period);
    if (seenSlot[key]) continue;
    seenSlot[key] = true;
    presentSlots.push({ year: y, period: row.period });
  }
  const missingPrior = missingPriorFiscalSlots(presentSlots, { year: asOf.year, period: asOf.period });
  const priorBanner = missingPriorBanner(missingPrior);
  const attachMissingPrior = kind === "pl" && columnLayout === "trailing";
  const reconcilingGroups = (opts.reconcilingGroups || []).slice();

  if (kind === "pl" && recon.status === "review_required" && !opts.skipAutoExclude && leftoverIncomeSummaryYtd) {
    const residual = recon.difference == null ? 0 : recon.difference;
    const contrib: Record<string, number> = {};
    for (let i = 0; i < accounts.length; i++) {
      const acct = accounts[i];
      if (mapping.accounts[String(acct.glNum || "").trim()] || mapping.groups[normGroup(acct.groupCode)]) continue;
      const g = normGroup(acct.groupCode);
      contrib[g] = (contrib[g] || 0) + acct.money.ytd * plLineNiSign(acct.lineId);
    }
    const found: string[] = [];
    const groups = Object.keys(contrib);
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (contrib[g] && nearMoney(contrib[g], residual)) found.push(g);
    }
    if (found.length) {
      const nextGroups: Record<string, string> = Object.assign({}, mapping.groups);
      for (let i = 0; i < found.length; i++) nextGroups[found[i]] = "exclude-ni";
      return buildStatement({
        kind: kind,
        periods: opts.periods,
        year: opts.year,
        month: opts.month,
        mapping: { groups: nextGroups, accounts: mapping.accounts },
        layout: opts.layout,
        layoutName: opts.layoutName,
        savedLayout: opts.savedLayout,
        skipAutoExclude: true,
        reconcilingGroups: found,
        budgetLines: opts.budgetLines,
        budgetName: opts.budgetName,
        budgetId: opts.budgetId,
        catalog: opts.catalog,
        scope: opts.scope,
        columnLayout: columnLayout,
        showBudgets: showBudgets,
      });
    }
  }

  return {
    kind: kind,
    title: kind === "bs" ? "Balance Sheet" : "Profit & Loss",
    asOf: asOf,
    layoutName: opts.layoutName || layout.name,
    savedLayout: opts.savedLayout === true,
    budget: finishBudgetMeta(opts, periodized),
    sections: layout.sections,
    lines: lines,
    accounts: accounts,
    recon: recon,
    unmappedGroups: unmapped.sort(),
    reconcilingGroups: reconcilingGroups.sort(),
    scope: opts.scope || defaultStatementScope(),
    columnLayout: columnLayout,
    showBudgets: showBudgets,
    columnTies: columnTies,
    missingPriorPeriods: attachMissingPrior ? missingPrior.length > 0 : undefined,
    missingPriorBanner: attachMissingPrior ? priorBanner : null,
  };
}

function centsMoney(n: number) {
  const v = moneyToCents(n) / 100;
  return v === 0 ? 0 : v;
}

function emptyRecon(status: DollarReconStatus, note: string): StatementRecon {
  return {
    status: status,
    label: glBooksStatusLabel(status),
    note: note,
    netIncome: 0,
    incomeSummary: null,
    difference: null,
    differencePct: null,
    incomeSummaryAvailable: false,
  };
}

function bsRecon(
  assets: StatementMoney | undefined,
  landE: StatementMoney | undefined,
  currentYearNi: StatementMoney | undefined
): StatementRecon {
  const a = assets ? assets.ytd : 0;
  const le = landE ? landE.ytd : 0;
  const ni = currentYearNi ? currentYearNi.ytd : 0;
  if (!a && !le && !ni) {
    return emptyRecon("incomplete", "No balance-sheet activity for this period.");
  }
  const books = glBooksVariance(a, le);
  const status = classifyStatementBooksVariance(books);
  return {
    status: status,
    label: glBooksStatusLabel(status),
    note:
      status === "reconciled"
        ? "Assets equal liabilities + equity + current-year net income within $1."
        : "Assets do not equal liabilities + equity + current-year net income within $1.",
    netIncome: ni,
    incomeSummary: le,
    difference: centsMoney(books.variance),
    differencePct: books.percent,
    incomeSummaryAvailable: true,
  };
}

function columnTie(netIncome: number, incomeSummary: number | null): StatementColumnTie {
  if (incomeSummary == null) {
    return {
      netIncome: netIncome,
      incomeSummary: null,
      difference: null,
    };
  }
  return {
    netIncome: netIncome,
    incomeSummary: incomeSummary,
    difference: centsMoney(netIncome - incomeSummary),
  };
}

function plColumnTies(
  net: StatementMoney | undefined,
  incomeSummaryMonth: number | null,
  incomeSummaryYtd: number | null,
  incomeSummaryPriorYtd: number | null,
  incomeSummaryLast12: number | null,
  incomeSummaryAvailable: boolean
): StatementColumnTies {
  const money = net || emptyMoney();
  if (!incomeSummaryAvailable) {
    return {
      current: columnTie(money.current, null),
      ytd: columnTie(money.ytd, null),
      priorYear: columnTie(money.priorYear, null),
      last12: columnTie(money.last12, null),
    };
  }
  return {
    current: columnTie(money.current, incomeSummaryMonth),
    ytd: columnTie(money.ytd, incomeSummaryYtd),
    priorYear: columnTie(money.priorYear, incomeSummaryPriorYtd),
    last12: columnTie(money.last12, incomeSummaryLast12),
  };
}

function plRecon(
  net: StatementMoney | undefined,
  incomeSummaryYtd: number,
  incomeSummaryAvailable: boolean
): StatementRecon {
  const ni = net ? net.ytd : 0;
  if (!incomeSummaryAvailable) {
    return {
      status: "incomplete",
      label: PL_INCOME_SUMMARY_UNAVAILABLE,
      note: PL_INCOME_SUMMARY_UNAVAILABLE,
      netIncome: ni,
      incomeSummary: null,
      difference: null,
      differencePct: null,
      incomeSummaryAvailable: false,
    };
  }
  const books = glBooksVariance(ni, incomeSummaryYtd);
  const status = classifyStatementBooksVariance(books);
  return {
    status: status,
    label: glBooksStatusLabel(status),
    note:
      status === "reconciled"
        ? "Net income ties to Income Summary within $1."
        : "Net income does not tie to Income Summary within $1. Open Mapping to place unmapped or misclassified accounts.",
    netIncome: ni,
    incomeSummary: incomeSummaryYtd,
    difference: centsMoney(ni - incomeSummaryYtd),
    differencePct: books.percent,
    incomeSummaryAvailable: true,
  };
}

/** True when P&L recon was skipped because Income Summary is absent. */
export function plIncomeSummaryUnavailable(recon?: Pick<StatementRecon, "incomeSummaryAvailable"> | null) {
  return !!(recon && recon.incomeSummaryAvailable === false);
}

/**
 * Single P&L comparison string. Absent Income Summary returns the status only —
 * never "$0.00" or "0.0%" for a missing account.
 */
export function formatPlReconComparison(recon: StatementRecon): string {
  if (plIncomeSummaryUnavailable(recon)) return PL_INCOME_SUMMARY_UNAVAILABLE;
  return (
    "net income " +
    fmtAcct(recon.netIncome) +
    " vs Income Summary " +
    fmtAcct(recon.incomeSummary) +
    " · difference " +
    fmtAcct(recon.difference) +
    " (" +
    fmtPct(recon.differencePct, true) +
    ")"
  );
}

/** Master admin strip: same comparison, or the unavailable status with no numbers. */
export function formatPlReconAdminStrip(recon: StatementRecon): string {
  if (plIncomeSummaryUnavailable(recon)) return PL_INCOME_SUMMARY_UNAVAILABLE;
  return "Admin: " + formatPlReconComparison(recon);
}

export { PL_INCOME_SUMMARY_UNAVAILABLE };

export function statementExportRows(built: BuiltStatement) {
  const moneyCols = statementColumnsFor(built);
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < built.lines.length; i++) {
    const line = built.lines[i];
    if (line.kind === "spacer") continue;
    const pad = line.indent ? "  ".repeat(line.indent) : "";
    const row: Record<string, unknown> = {
      line: pad + line.label,
      kind: line.kind,
    };
    for (let c = 0; c < moneyCols.length; c++) {
      const col = moneyCols[c];
      row[col.key] = line.kind === "header" ? "" : statementColumnValue(line.money, col.key);
    }
    rows.push(row);
  }
  return rows;
}

export function statementExportColumns(built?: BuiltStatement) {
  const moneyCols = statementColumnsFor(built);
  const cols: Array<{ key: string; label: string; format?: string }> = [
    { key: "line", label: "Line" },
    { key: "kind", label: "Kind" },
  ];
  for (let i = 0; i < moneyCols.length; i++) {
    const col = moneyCols[i];
    cols.push({
      key: col.key,
      label: col.label,
      format: col.format === "pct" ? "number" : "money",
    });
  }
  return cols;
}

export type MappingIssue = "unmapped" | "misclassified" | "reconciling" | "";

export type MappingCatalogRow = {
  glNum: string;
  glDesc: string;
  groupCode: string;
  statement: string;
  lineId: string;
  defaultLineId: string;
  issue: MappingIssue;
  issueLabel: string;
};

function nearMoney(a: number, b: number) {
  return Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.02;
}

export function annotateMappingRows(rows: MappingCatalogRow[], built: BuiltStatement): MappingCatalogRow[] {
  const incomeSummary = built.recon.incomeSummary;
  const isUnavailable = plIncomeSummaryUnavailable(built.recon) || incomeSummary == null;
  const residual = isUnavailable || incomeSummary == null ? null : (built.recon.netIncome || 0) - incomeSummary;
  const groupContrib: Record<string, number> = {};
  for (let i = 0; i < built.accounts.length; i++) {
    const acct = built.accounts[i];
    const g = normGroup(acct.groupCode);
    groupContrib[g] = (groupContrib[g] || 0) + acct.money.ytd * plLineNiSign(acct.lineId);
  }
  const out: MappingCatalogRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let issue: MappingIssue = "";
    let issueLabel = "";
    if (row.lineId === "other-pl" || row.lineId === "other-opex" || row.lineId === "other-eq") {
      issue = "unmapped";
      issueLabel = "Unmapped";
    } else if (row.statement === "Other") {
      issue = "misclassified";
      issueLabel = "Not on Inform IS/BS";
    } else if (
      built.kind === "pl" &&
      !isUnavailable &&
      residual != null &&
      ((built.reconcilingGroups || []).indexOf(normGroup(row.groupCode)) >= 0 ||
        (Math.abs(residual) > 0.005 && nearMoney(groupContrib[normGroup(row.groupCode)] || 0, residual)))
    ) {
      issue = "reconciling";
      issueLabel = "Explains Income Summary gap";
    }
    out.push({
      glNum: row.glNum,
      glDesc: row.glDesc,
      groupCode: row.groupCode,
      statement: row.statement,
      lineId: row.lineId,
      defaultLineId: row.defaultLineId,
      issue: issue,
      issueLabel: issueLabel,
    });
  }
  out.sort(function (a, b) {
    function rank(issue: MappingIssue) {
      if (issue === "unmapped") return 0;
      if (issue === "misclassified") return 1;
      if (issue === "reconciling") return 2;
      return 3;
    }
    const r = rank(a.issue) - rank(b.issue);
    if (r) return r;
    const g = a.groupCode.localeCompare(b.groupCode);
    if (g) return g;
    return a.glNum.localeCompare(b.glNum);
  });
  return out;
}

export function mappingCatalog(periods: GlPeriod[], kind: StatementKind, mapping: StatementMapping) {
  const seen: Record<string, boolean> = {};
  const rows: MappingCatalogRow[] = [];
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    const key = accountKey(row.glNum, row.groupCode);
    if (seen[key]) continue;
    if (kind === "pl" && row.statement === "BS") continue;
    if (kind === "bs" && row.statement === "IS") continue;
    seen[key] = true;
    rows.push({
      glNum: row.glNum,
      glDesc: row.glDesc,
      groupCode: row.groupCode,
      statement: row.statement,
      lineId: resolveLineId(kind, row.groupCode, row.glNum, row.statement, mapping),
      defaultLineId: defaultLineIdForGroup(kind, row.groupCode),
      issue: "",
      issueLabel: "",
    });
  }
  rows.sort(function (a, b) {
    const g = a.groupCode.localeCompare(b.groupCode);
    if (g) return g;
    return a.glNum.localeCompare(b.glNum);
  });
  return rows;
}

export function layoutLineChoices(kind: StatementKind, layout?: StatementLayout) {
  const src = layout && layout.lines && layout.lines.length ? layout : defaultLayoutFor(kind);
  const out: Array<{ id: string; label: string }> = [];
  for (let i = 0; i < src.lines.length; i++) {
    if (src.lines[i].kind !== "line") continue;
    out.push({ id: src.lines[i].id, label: src.lines[i].label });
  }
  return out;
}

export function accountActivity(periods: GlPeriod[], glNum: string) {
  const want = String(glNum || "").trim();
  const months: Array<{ period: number; year: number; endDate: string; amount: number; endBal: number }> = [];
  for (let i = 0; i < periods.length; i++) {
    if (String(periods[i].glNum || "").trim() !== want) continue;
    months.push({
      period: periods[i].period,
      year: periodYear(periods[i]),
      endDate: periods[i].endDate,
      amount: periods[i].amount,
      endBal: periods[i].endBal,
    });
  }
  months.sort(function (a, b) {
    if (a.year !== b.year) return a.year - b.year;
    return a.period - b.period;
  });
  return months;
}

/** Sum monthly activity for the GL accounts on one statement line. */
export function lineActivity(periods: GlPeriod[], glNums: string[]) {
  const want: Record<string, true> = {};
  for (let i = 0; i < glNums.length; i++) {
    const n = String(glNums[i] || "").trim();
    if (n) want[n] = true;
  }
  const byKey: Record<string, { period: number; year: number; endDate: string; amount: number; endBal: number }> = {};
  for (let i = 0; i < periods.length; i++) {
    const row = periods[i];
    if (!want[String(row.glNum || "").trim()]) continue;
    const year = periodYear(row);
    const key = year + "-" + row.period;
    if (!byKey[key]) {
      byKey[key] = { period: row.period, year: year, endDate: row.endDate, amount: 0, endBal: 0 };
    }
    byKey[key].amount += row.amount;
    byKey[key].endBal += row.endBal;
    if (row.endDate && row.endDate > byKey[key].endDate) byKey[key].endDate = row.endDate;
  }
  const months = Object.keys(byKey).map(function (key) {
    return byKey[key];
  });
  months.sort(function (a, b) {
    if (a.year !== b.year) return a.year - b.year;
    return a.period - b.period;
  });
  return months;
}
