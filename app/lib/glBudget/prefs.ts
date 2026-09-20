/**
 * Budget scope + version contract (Phase 2).
 *
 * Persistence lives on existing public.gl_budget (no new table).
 * Owner ALTER is app/lib/glBudget/owner-setup.sql — request paths probe and
 * never ADD COLUMN. NTE_* stay read-only.
 *
 * Coder 1 (import → GL map): pass versionKind / scope on findOrCreateBudget
 * or POST /api/gl/budgets and /api/gl/budgets/import. Do not invent gl_num.
 *
 * Coder 2 (#285 Ready): reuse STATEMENT_MONEY_COLUMNS + finishReportValues
 * + fmtAcct / fmtPct. Do not fork variance math here.
 *
 * Coder 5 (Excel/PDF package): consume packageRef / versions / scope from
 * GET /api/gl/budgets and GET /api/gl/budgets/:id. Query hooks:
 *   budgetId, version, scope, branch, dept, account, compare
 */

import { finishReportValues, formatReportValue } from "../financial-reporting/columns";
import type { FinancialReportValues } from "../financial-reporting/types";
import { tenantDisplayLabel } from "../auth/tenantFilter";

export const GL_BUDGET_VERSIONS = ["original", "revised", "forecast"] as const;
export type GlBudgetVersionKind = (typeof GL_BUDGET_VERSIONS)[number];

export const GL_BUDGET_SCOPE_KINDS = ["company", "branch", "dept", "account"] as const;
export type GlBudgetScopeKind = (typeof GL_BUDGET_SCOPE_KINDS)[number];

export type GlBudgetScope = {
  kind: GlBudgetScopeKind;
  /** Session company tag (nte_* tenant_id). Empty means current tenant. */
  company: string;
  /** Sidebar / nte_invoice_h.branch. Label only — nte_glb has no branch cut. */
  branch: string;
  /** GL group_code (import maps dept/department → group). */
  dept: string;
  /** nte_glb.gl_num from the tenant catalog. Never a made-up account. */
  account: string;
};

export type GlBudgetPrefs = {
  versionKind: GlBudgetVersionKind;
  scope: GlBudgetScope;
};

export type GlBudgetPackageRef = {
  budgetId: string;
  name: string;
  fiscalYear: string;
  status: string;
  versionKind: GlBudgetVersionKind;
  versionLabel: string;
  scope: GlBudgetScope;
  scopeLabel: string;
};

export type GlBudgetFamily = {
  key: string;
  name: string;
  fiscalYear: string;
  scope: GlBudgetScope;
  scopeLabel: string;
  versions: GlBudgetPackageRef[];
};

export type GlBudgetVersionCompareRow = {
  key: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  left: number;
  right: number;
  values: FinancialReportValues;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function emptyBudgetScope(company?: string): GlBudgetScope {
  return {
    kind: "company",
    company: str(company),
    branch: "",
    dept: "",
    account: "",
  };
}

export function defaultBudgetPrefs(company?: string): GlBudgetPrefs {
  return { versionKind: "original", scope: emptyBudgetScope(company) };
}

export function parseBudgetVersionKind(value: unknown): GlBudgetVersionKind {
  const raw = str(value).toLowerCase();
  for (let i = 0; i < GL_BUDGET_VERSIONS.length; i++) {
    if (GL_BUDGET_VERSIONS[i] === raw) return GL_BUDGET_VERSIONS[i];
  }
  return "original";
}

export function parseBudgetScopeKind(value: unknown): GlBudgetScopeKind {
  const raw = str(value).toLowerCase();
  if (raw === "department") return "dept";
  for (let i = 0; i < GL_BUDGET_SCOPE_KINDS.length; i++) {
    if (GL_BUDGET_SCOPE_KINDS[i] === raw) return GL_BUDGET_SCOPE_KINDS[i];
  }
  return "company";
}

export function parseBudgetScope(raw: unknown, fallbackCompany?: string): GlBudgetScope {
  const scope = emptyBudgetScope(fallbackCompany);
  if (!raw || typeof raw !== "object") {
    const kind = parseBudgetScopeKind(raw);
    scope.kind = kind;
    return normalizeBudgetScope(scope);
  }
  const row = raw as Record<string, unknown>;
  scope.kind = parseBudgetScopeKind(row.kind || row.scopeKind || row.scope_kind);
  scope.company = str(row.company || row.scopeCompany || row.scope_company) || str(fallbackCompany);
  scope.branch = str(row.branch || row.scopeBranch || row.scope_branch);
  scope.dept = str(row.dept || row.department || row.scopeDept || row.scope_dept || row.groupCode || row.group_code);
  scope.account = str(row.account || row.glNum || row.gl_num || row.scopeAccount || row.scope_account);
  return normalizeBudgetScope(scope);
}

export function normalizeBudgetScope(scope: GlBudgetScope): GlBudgetScope {
  const next: GlBudgetScope = {
    kind: parseBudgetScopeKind(scope.kind),
    company: str(scope.company),
    branch: str(scope.branch),
    dept: str(scope.dept),
    account: str(scope.account),
  };
  if (next.kind === "company") {
    next.branch = "";
    next.dept = "";
    next.account = "";
  } else if (next.kind === "branch") {
    next.dept = "";
    next.account = "";
  } else if (next.kind === "dept") {
    next.branch = "";
    next.account = "";
  } else if (next.kind === "account") {
    next.branch = "";
    next.dept = "";
  }
  return next;
}

export function parseBudgetPrefs(raw: unknown, fallbackCompany?: string): GlBudgetPrefs {
  if (!raw || typeof raw !== "object") {
    return {
      versionKind: parseBudgetVersionKind(raw),
      scope: emptyBudgetScope(fallbackCompany),
    };
  }
  const row = raw as Record<string, unknown>;
  return {
    versionKind: parseBudgetVersionKind(row.versionKind || row.version_kind || row.version),
    scope: parseBudgetScope(row.scope || row, fallbackCompany),
  };
}

export function budgetVersionLabel(kind: unknown) {
  const parsed = parseBudgetVersionKind(kind);
  if (parsed === "revised") return "Revised";
  if (parsed === "forecast") return "Forecast";
  return "Original";
}

export function budgetScopeKindLabel(kind: unknown) {
  const parsed = parseBudgetScopeKind(kind);
  if (parsed === "branch") return "Branch";
  if (parsed === "dept") return "Dept";
  if (parsed === "account") return "Account";
  return "Company";
}

export function budgetScopeLabel(
  scope: GlBudgetScope,
  display?: { companyTag?: string | null; name?: string | null }
) {
  const normalized = normalizeBudgetScope(scope);
  const company = tenantDisplayLabel({
    companyTag: display && display.companyTag != null ? display.companyTag : normalized.company,
    name: display && display.name,
  }) || normalized.company || "Company";
  if (normalized.kind === "branch") {
    return normalized.branch ? "Branch " + normalized.branch : "Branch (pick one)";
  }
  if (normalized.kind === "dept") {
    return normalized.dept ? "Dept " + normalized.dept : "Dept (pick a GL group)";
  }
  if (normalized.kind === "account") {
    return normalized.account ? "Account " + normalized.account : "Account (pick a GL account)";
  }
  return company;
}

export function budgetFamilyKey(name: string, fiscalYear: string, scope: GlBudgetScope) {
  const normalized = normalizeBudgetScope(scope);
  return [
    str(name).toLowerCase(),
    str(fiscalYear),
    normalized.kind,
    normalized.company.toLowerCase(),
    normalized.branch.toLowerCase(),
    normalized.dept.toLowerCase(),
    normalized.account.toLowerCase(),
  ].join("|");
}

export function sameBudgetFamily(
  a: { name: string; fiscalYear: string; scope: GlBudgetScope },
  b: { name: string; fiscalYear: string; scope: GlBudgetScope }
) {
  return budgetFamilyKey(a.name, a.fiscalYear, a.scope) === budgetFamilyKey(b.name, b.fiscalYear, b.scope);
}

export function budgetPackageRef(
  header: {
    id: string;
    name: string;
    fiscalYear: string;
    status: string;
    versionKind?: unknown;
    scope?: GlBudgetScope;
  },
  display?: { companyTag?: string | null; name?: string | null }
): GlBudgetPackageRef {
  const prefs = parseBudgetPrefs(
    { versionKind: header.versionKind, scope: header.scope },
    header.scope && header.scope.company
  );
  return {
    budgetId: header.id,
    name: header.name,
    fiscalYear: header.fiscalYear,
    status: header.status,
    versionKind: prefs.versionKind,
    versionLabel: budgetVersionLabel(prefs.versionKind),
    scope: prefs.scope,
    scopeLabel: budgetScopeLabel(prefs.scope, display),
  };
}

export function groupBudgetFamilies(
  budgets: {
    id: string;
    name: string;
    fiscalYear: string;
    status: string;
    versionKind?: unknown;
    scope?: GlBudgetScope;
  }[],
  display?: { companyTag?: string | null; name?: string | null }
): GlBudgetFamily[] {
  const map: Record<string, GlBudgetFamily> = {};
  const order: string[] = [];
  for (let i = 0; i < budgets.length; i++) {
    const ref = budgetPackageRef(budgets[i], display);
    const key = budgetFamilyKey(ref.name, ref.fiscalYear, ref.scope);
    if (!map[key]) {
      map[key] = {
        key: key,
        name: ref.name,
        fiscalYear: ref.fiscalYear,
        scope: ref.scope,
        scopeLabel: ref.scopeLabel,
        versions: [],
      };
      order.push(key);
    }
    map[key].versions.push(ref);
  }
  for (let i = 0; i < order.length; i++) {
    map[order[i]].versions.sort(function (a, b) {
      return GL_BUDGET_VERSIONS.indexOf(a.versionKind) - GL_BUDGET_VERSIONS.indexOf(b.versionKind);
    });
  }
  return order.map(function (key) {
    return map[key];
  });
}

export function parseBudgetPrefsQuery(
  searchParams: URLSearchParams,
  fallbackCompany?: string
): GlBudgetPrefs & { budgetId: string; compare: string } {
  const prefs = parseBudgetPrefs(
    {
      versionKind: searchParams.get("version"),
      scope: {
        kind: searchParams.get("scope"),
        company: searchParams.get("company") || fallbackCompany,
        branch: searchParams.get("branch"),
        dept: searchParams.get("dept") || searchParams.get("group"),
        account: searchParams.get("account") || searchParams.get("glNum"),
      },
    },
    fallbackCompany
  );
  return {
    versionKind: prefs.versionKind,
    scope: prefs.scope,
    budgetId: str(searchParams.get("budgetId") || searchParams.get("budget")),
    compare: str(searchParams.get("compare")),
  };
}

export function budgetPrefsToSearch(prefs: {
  versionKind?: unknown;
  scope?: GlBudgetScope;
  budgetId?: string;
  compare?: string;
}) {
  const params = new URLSearchParams();
  const version = parseBudgetVersionKind(prefs.versionKind);
  if (version !== "original") params.set("version", version);
  const scope = normalizeBudgetScope(prefs.scope || emptyBudgetScope());
  if (scope.kind !== "company") params.set("scope", scope.kind);
  if (scope.company) params.set("company", scope.company);
  if (scope.branch) params.set("branch", scope.branch);
  if (scope.dept) params.set("dept", scope.dept);
  if (scope.account) params.set("account", scope.account);
  if (prefs.budgetId) params.set("budgetId", prefs.budgetId);
  if (prefs.compare) params.set("compare", prefs.compare);
  return params;
}

export function lineMatchesBudgetScope(
  line: { glNum?: string; groupCode?: string },
  scope: GlBudgetScope
) {
  const normalized = normalizeBudgetScope(scope);
  if (normalized.kind === "account") {
    if (!normalized.account) return true;
    return str(line.glNum).toLowerCase() === normalized.account.toLowerCase();
  }
  if (normalized.kind === "dept") {
    if (!normalized.dept) return true;
    return str(line.groupCode).toLowerCase() === normalized.dept.toLowerCase();
  }
  return true;
}

export function filterLinesByBudgetScope<T extends { glNum?: string; groupCode?: string }>(
  lines: T[],
  scope: GlBudgetScope
) {
  const out: T[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lineMatchesBudgetScope(lines[i], scope)) out.push(lines[i]);
  }
  return out;
}

function lineCompareKey(line: { glNum?: string; groupCode?: string; period?: number }) {
  return str(line.glNum).toLowerCase() + "|" + str(line.groupCode).toLowerCase() + "|" + String(line.period || 0);
}

/**
 * Version-vs-version rows. Variance math is Coder 2 finishReportValues
 * (right as YTD, left as priorYear) — do not reimplement $/%.
 */
export function compareBudgetVersionLines(
  leftLines: { glNum?: string; groupCode?: string; glDesc?: string; period?: number; amount?: number }[],
  rightLines: { glNum?: string; groupCode?: string; glDesc?: string; period?: number; amount?: number }[]
): GlBudgetVersionCompareRow[] {
  const leftMap: Record<string, (typeof leftLines)[number]> = {};
  const keys: string[] = [];
  for (let i = 0; i < leftLines.length; i++) {
    const key = lineCompareKey(leftLines[i]);
    if (!leftMap[key]) keys.push(key);
    leftMap[key] = leftLines[i];
  }
  const rightMap: Record<string, (typeof rightLines)[number]> = {};
  for (let i = 0; i < rightLines.length; i++) {
    const key = lineCompareKey(rightLines[i]);
    if (!leftMap[key] && !rightMap[key]) keys.push(key);
    rightMap[key] = rightLines[i];
  }
  const out: GlBudgetVersionCompareRow[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const left = leftMap[key];
    const right = rightMap[key];
    const leftAmt = left && Number.isFinite(Number(left.amount)) ? Number(left.amount) : 0;
    const rightAmt = right && Number.isFinite(Number(right.amount)) ? Number(right.amount) : 0;
    const sample = right || left;
    out.push({
      key: key,
      glNum: str(sample && sample.glNum),
      groupCode: str(sample && sample.groupCode),
      glDesc: str((right && right.glDesc) || (left && left.glDesc)),
      period: sample && sample.period ? Number(sample.period) : 0,
      left: leftAmt,
      right: rightAmt,
      values: finishReportValues(rightAmt, rightAmt, leftAmt),
    });
  }
  out.sort(function (a, b) {
    const g = a.groupCode.localeCompare(b.groupCode);
    if (g) return g;
    const n = a.glNum.localeCompare(b.glNum);
    if (n) return n;
    return a.period - b.period;
  });
  return out;
}

export function formatBudgetCompareValue(format: "money" | "pct", value: number | null | undefined) {
  return formatReportValue(format, value);
}

export function catalogHasAccount(accounts: { glNum: string }[], glNum: string) {
  const want = str(glNum).toLowerCase();
  if (!want) return false;
  for (let i = 0; i < accounts.length; i++) {
    if (str(accounts[i].glNum).toLowerCase() === want) return true;
  }
  return false;
}

export function catalogHasGroup(groups: { code: string }[], code: string) {
  const want = str(code).toLowerCase();
  if (!want) return false;
  for (let i = 0; i < groups.length; i++) {
    if (str(groups[i].code).toLowerCase() === want) return true;
  }
  return false;
}
