/**
 * Consolidated company vs branch scope for formatted P&L / balance sheet.
 *
 * Uses the existing sidebar `branch` filter (same chip / Clear filters contract).
 * All branches → consolidated company. One branch → recut when the ledger
 * posts a matching GL suffix. Do not invent a second report stack.
 *
 * Period math stays on Coder 1 contracts when #287 lands:
 *   `parseReportingPeriodQuery` / `resolveReportingPeriod` /
 *   `loadFinancialReportingPackage` from `app/lib/financial-reporting`.
 * This module only adds branch scope after periods are loaded. It does not
 * redefine fiscal period, statement columns, or saved layouts.
 */

export type StatementScopeKind = "consolidated" | "branch";

export type StatementScope = {
  kind: StatementScopeKind;
  /** Sidebar branch when the user asked for one. Null on All branches. */
  branch: string | null;
  /** User-facing label for the numbers on the statement. */
  label: string;
  /** True when the periods on the page match `kind`. */
  applied: boolean;
  note: string;
};

export type ScopedPeriod = {
  branch?: string | null;
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

export function emptyToNullBranch(value: unknown): string | null {
  const text = str(value);
  if (!text) return null;
  const lower = text.toLowerCase();
  if (lower === "all" || lower === "unknown") return null;
  return text;
}

/** Pad numeric branch/suffix codes so "1" and "01" match. */
export function normalizeGlBranchKey(value: unknown): string {
  const text = str(value);
  if (!text) return "";
  if (/^[0-9]+$/.test(text)) {
    if (text.length <= 2) return text.padStart(2, "0");
    return text;
  }
  return text.toUpperCase();
}

export function matchesStatementBranch(rowBranch: unknown, selected: string): boolean {
  const want = normalizeGlBranchKey(selected);
  if (!want) return false;
  return normalizeGlBranchKey(rowBranch) === want;
}

export function parseStatementScope(branchRaw: unknown): StatementScope {
  const branch = emptyToNullBranch(branchRaw);
  if (!branch) {
    return {
      kind: "consolidated",
      branch: null,
      label: "Consolidated company",
      applied: true,
      note: "All branches. Same Filters chip as All br.",
    };
  }
  return {
    kind: "branch",
    branch: branch,
    label: "Branch " + branch,
    applied: false,
    note: "Branch " + branch + " from Filters.",
  };
}

export function parseStatementScopeFromSearch(searchParams: { get(name: string): string | null }): StatementScope {
  return parseStatementScope(searchParams.get("branch"));
}

export function defaultStatementScope(): StatementScope {
  return parseStatementScope(null);
}

export function filterPeriodsForScope<T extends ScopedPeriod>(periods: T[], scope: StatementScope): T[] {
  if (scope.kind !== "branch" || !scope.branch) return periods;
  const out: T[] = [];
  for (let i = 0; i < periods.length; i++) {
    if (matchesStatementBranch(periods[i].branch, scope.branch)) out.push(periods[i]);
  }
  return out;
}

/**
 * Apply the requested sidebar branch. If the ledger has no matching suffix,
 * keep company-wide periods and say so — do not label company books as a branch.
 */
export function resolveStatementScope<T extends ScopedPeriod>(
  requested: StatementScope,
  periods: T[]
): { scope: StatementScope; periods: T[] } {
  if (requested.kind !== "branch" || !requested.branch) {
    return { scope: requested, periods: periods };
  }
  const matched = filterPeriodsForScope(periods, requested);
  if (matched.length) {
    return {
      scope: {
        kind: "branch",
        branch: requested.branch,
        label: "Branch " + requested.branch,
        applied: true,
        note: "Branch " + requested.branch + " from Filters. Same statement layout as consolidated.",
      },
      periods: matched,
    };
  }
  return {
    scope: {
      kind: "consolidated",
      branch: requested.branch,
      label: "Consolidated company",
      applied: false,
      note:
        "Branch " +
        requested.branch +
        " is set in Filters. These books are company-wide — the ledger is not cut by that branch.",
    },
    periods: periods,
  };
}

export function statementScopeChip(scope: StatementScope | null | undefined): string {
  if (!scope) return "Consolidated";
  if (scope.kind === "branch" && scope.applied) return scope.label;
  return "Consolidated";
}
