import { parseFinancialReportScope } from "./financial-reporting";
import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { listGlBudgetLines, listGlBudgets } from "./glBudget/store";
import type { GlBudgetLine } from "./glBudget/types";
import {
  resolveStatementPeriod,
  statementCalendarAsOf,
  statementFiscalAsOf,
} from "./glStatement/periodAdapter";
import {
  accountActivity,
  buildStatement,
  emptyMapping,
  layoutLineChoices,
  mappingCatalog,
  parseStatementKind,
  pickStatementBudget,
  type BuiltStatement,
  type StatementBudgetLine,
  type StatementKind,
  type StatementLayout,
  type StatementMapping,
} from "./glStatement";
import { applyCashFlowLayout } from "./glStatementLayout";
import { parseStatementScope, resolveStatementScope, type ScopedPeriod } from "./glStatementScope";
import { loadActiveStatementLayout, loadStatementLayout } from "./glStatement/store";
import { statementAsOfForColumns } from "./glStatementPeriod";

function scopeFromRequest<T extends ScopedPeriod>(request: Request, periods: T[]) {
  const reportScope = parseFinancialReportScope(new URL(request.url).searchParams);
  return resolveStatementScope(parseStatementScope(reportScope.branch), periods);
}

async function resolveSavedLayout(opts: {
  request?: Request;
  tenantId?: string | null;
  kind: StatementKind;
  layoutId?: string | null;
}) {
  let mapping: StatementMapping = emptyMapping();
  let layoutName = "";
  let saved = false;
  let layout: StatementLayout | undefined;
  if (!opts.tenantId) {
    return { mapping: mapping, layoutName: layoutName, saved: saved, layout: layout };
  }
  let layoutId = String(opts.layoutId || "").trim();
  if (!layoutId && opts.request) {
    layoutId = String(new URL(opts.request.url).searchParams.get("layout") || "").trim();
  }
  try {
    const savedLayout = layoutId
      ? await loadStatementLayout(opts.tenantId, layoutId)
      : await loadActiveStatementLayout(opts.tenantId, opts.kind);
    if (savedLayout && savedLayout.kind === opts.kind) {
      mapping = savedLayout.mapping;
      layoutName = savedLayout.name;
      saved = true;
      layout = savedLayout.definition;
    }
  } catch {
    mapping = emptyMapping();
  }
  return { mapping: mapping, layoutName: layoutName, saved: saved, layout: layout };
}

/** Best-effort: missing/unreadable gl_budget must not break the statement. */
async function loadStatementBudget(
  tenantId: string | null | undefined,
  fiscalYear: number,
  pick: string | null | { budgetId?: string | null; versionKind?: string | null; scopeKind?: string | null; branch?: string | null; dept?: string | null; account?: string | null }
): Promise<{ id: string | null; name: string | null; lines: StatementBudgetLine[] }> {
  const empty = { id: null, name: null, lines: [] as StatementBudgetLine[] };
  if (!tenantId) return empty;
  try {
    const budgets = await listGlBudgets(tenantId);
    const picked = pickStatementBudget(budgets, fiscalYear, pick);
    if (!picked) return empty;
    const raw = await listGlBudgetLines(tenantId, picked.id);
    const versionLabel = picked.versionKind && picked.versionKind !== "original" ? " · " + picked.versionKind : "";
    return {
      id: picked.id,
      name: picked.name + versionLabel,
      lines: raw.map(function (line: GlBudgetLine): StatementBudgetLine {
        return {
          glNum: line.glNum,
          groupCode: line.groupCode,
          period: line.period,
          amount: line.amount,
        };
      }),
    };
  } catch {
    return empty;
  }
}

export async function loadBuiltStatement(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const url = new URL(opts.request.url);
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  const asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const kind = opts.kind || parseStatementKind(url.searchParams.get("kind"));
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: kind,
  });
  const budget = await loadStatementBudget(
    opts.tenantId,
    asOf.year || fiscal.year || 0,
    {
      budgetId: url.searchParams.get("budgetId") || url.searchParams.get("budget"),
      versionKind: url.searchParams.get("version"),
      scopeKind: url.searchParams.get("scope"),
      branch: url.searchParams.get("branch"),
      dept: url.searchParams.get("dept"),
      account: url.searchParams.get("account"),
    }
  );
  return buildStatement({
    kind: kind,
    periods: scoped.periods,
    year: asOf.year || fiscal.year,
    month: asOf.period || fiscal.month,
    mapping: saved.mapping,
    layout: saved.layout,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    scope: scoped.scope,
    budgetLines: budget.lines,
    budgetName: budget.name,
    budgetId: budget.id,
  });
}

export async function loadStatementPackage(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
}): Promise<{
  year: number | null;
  month: number | null;
  periodCount: number;
  pl: BuiltStatement;
  bs: BuiltStatement;
  cashFlow: CashFlowStatement | null;
}> {
  const url = new URL(opts.request.url);
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  const calendar = statementCalendarAsOf(resolved.period, resolved.query);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  const year = asOf.year || fiscal.year;
  const month = asOf.period || fiscal.month;
  const budget = await loadStatementBudget(opts.tenantId, asOf.year || fiscal.year || 0, url.searchParams.get("budgetId"));
  const plLayout = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: "pl",
  });
  const bsLayout = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: "bs",
  });
  const cfYear = calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear);
  // Coder 1 O/I/F: pass { groupMap } when the GL import/map lands.
  let cashFlow = cfYear ? buildCashFlowStatement(scoped.periods, cfYear, calendar.month) : null;
  if (cashFlow && opts.tenantId) {
    try {
      const cfSaved = await loadActiveStatementLayout(opts.tenantId, "cf");
      if (cfSaved && cfSaved.kind === "cf") {
        cashFlow = applyCashFlowLayout(cashFlow, cfSaved.definition);
      }
    } catch {
      /* keep computed cash flow if layout store is unset */
    }
  }
  return {
    year: year,
    month: month,
    periodCount: scoped.periods.length,
    pl: buildStatement({
      kind: "pl",
      periods: scoped.periods,
      year: year,
      month: month,
      mapping: plLayout.mapping,
      layout: plLayout.layout,
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.saved,
      scope: scoped.scope,
      budgetLines: budget.lines,
      budgetName: budget.name,
      budgetId: budget.id,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: scoped.periods,
      year: year,
      month: month,
      mapping: bsLayout.mapping,
      layout: bsLayout.layout,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.saved,
      scope: scoped.scope,
      budgetLines: budget.lines,
      budgetName: budget.name,
      budgetId: budget.id,
    }),
    cashFlow: cashFlow,
  };
}

export async function loadStatementMappingPage(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind: StatementKind;
}) {
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: opts.kind,
  });
  return {
    kind: opts.kind,
    mapping: saved.mapping,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    definition: saved.layout || null,
    rows: mappingCatalog(resolved.periods, opts.kind, saved.mapping),
    choices: layoutLineChoices(opts.kind, saved.layout),
  };
}

export async function loadAccountActivity(opts: {
  request: Request;
  companyTag: string | null;
  glNum: string;
}) {
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  return {
    glNum: opts.glNum,
    scope: scoped.scope,
    months: accountActivity(scoped.periods, opts.glNum),
  };
}
