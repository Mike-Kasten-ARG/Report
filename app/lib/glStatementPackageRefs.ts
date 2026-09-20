/**
 * Package query hooks aligned with Coder 3 #291.
 * Uses parseBudgetPrefsQuery — do not invent a second version/scope parser.
 */

import { parseBudgetPrefsQuery } from "./glBudget/prefs";

export type StatementPackageBudgetRefQuery = {
  budgetId: string;
  version: string;
  scope: string;
  branch: string;
  dept: string;
  account: string;
};

export function emptyStatementPackageBudgetRefQuery(): StatementPackageBudgetRefQuery {
  return {
    budgetId: "",
    version: "",
    scope: "",
    branch: "",
    dept: "",
    account: "",
  };
}

export function parseStatementPackageBudgetRefQuery(
  search: URLSearchParams | null | undefined,
  fallbackCompany?: string
): StatementPackageBudgetRefQuery {
  const parsed = parseBudgetPrefsQuery(search || new URLSearchParams(), fallbackCompany);
  return {
    budgetId: parsed.budgetId,
    version: parsed.versionKind,
    scope: parsed.scope.kind,
    branch: parsed.scope.branch,
    dept: parsed.scope.dept,
    account: parsed.scope.account,
  };
}

function headerVersionKind(row: Record<string, unknown>): string {
  return String(row.versionKind || row.version_kind || "").trim().toLowerCase();
}

function headerScope(row: Record<string, unknown>): {
  kind: string;
  branch: string;
  dept: string;
  account: string;
} {
  const scope = row.scope && typeof row.scope === "object" ? (row.scope as Record<string, unknown>) : {};
  return {
    kind: String(row.scopeKind || row.scope_kind || scope.kind || "").trim().toLowerCase(),
    branch: String(scope.branch || row.scopeBranch || row.scope_branch || "").trim(),
    dept: String(scope.dept || row.scopeDept || row.scope_dept || "").trim(),
    account: String(scope.account || row.scopeAccount || row.scope_account || "").trim(),
  };
}

/** True when at least one header already has #291 version/scope fields. */
export function packageBudgetHeadersHaveRefs(rows: unknown[]): boolean {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as Record<string, unknown>;
    if (!row || typeof row !== "object") continue;
    if (headerVersionKind(row) || headerScope(row).kind) return true;
  }
  return false;
}

export function packageBudgetMatchesRef(
  header: unknown,
  query: StatementPackageBudgetRefQuery
): boolean {
  if (!header || typeof header !== "object") return false;
  const row = header as Record<string, unknown>;
  if (query.version && headerVersionKind(row) && headerVersionKind(row) !== query.version) return false;
  const scope = headerScope(row);
  if (query.scope && query.scope !== "company" && scope.kind && scope.kind !== query.scope) return false;
  if (query.branch && scope.branch && scope.branch.toLowerCase() !== query.branch.toLowerCase()) return false;
  if (query.dept && scope.dept && scope.dept.toLowerCase() !== query.dept.toLowerCase()) return false;
  if (query.account && scope.account && scope.account.toLowerCase() !== query.account.toLowerCase()) return false;
  return true;
}

export function filterPackageBudgetsByRef<T>(
  budgets: T[],
  query: StatementPackageBudgetRefQuery
): T[] {
  const hasFilter = !!(
    (query.version && query.version !== "original") ||
    (query.scope && query.scope !== "company") ||
    query.branch ||
    query.dept ||
    query.account
  );
  if (!hasFilter || !packageBudgetHeadersHaveRefs(budgets)) return budgets;
  const out: T[] = [];
  for (let i = 0; i < budgets.length; i++) {
    if (packageBudgetMatchesRef(budgets[i], query)) out.push(budgets[i]);
  }
  return out;
}
