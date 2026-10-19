import { parseFinancialReportScope } from "./financial-reporting";
import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { listGlBudgetLines, listGlBudgets, type GlBudgetLine } from "app/lib/glBudget";
import {
  resolveStatementPeriod,
  statementCalendarAsOf,
  statementFiscalAsOf,
} from "./glStatement/periodAdapter";
import {
  accountActivity,
  buildStatement,
  lineActivity,
  emptyMapping,
  annotateMappingRows,
  layoutLineChoices,
  mappingCatalog,
  parseStatementKind,
  parseStatementBudgetPick,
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
  tenantId: string | string[] | null | undefined,
  fiscalYear: number,
  pick: string | null | ReturnType<typeof parseStatementBudgetPick>
): Promise<{ id: string | null; name: string | null; lines: StatementBudgetLine[] }> {
  const empty = { id: null, name: null, lines: [] as StatementBudgetLine[] };
  if (!tenantId || (Array.isArray(tenantId) && !tenantId.length)) return empty;
  try {
    const budgets = await listGlBudgets(tenantId);
    const picked = pickStatementBudget(budgets, fiscalYear, pick);
    if (!picked) return empty;
    const raw = await listGlBudgetLines(picked.tenantId || (Array.isArray(tenantId) ? tenantId[0] : tenantId), picked.id);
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
  load: import("./glScope").GlLoadScope;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const url = new URL(opts.request.url);
  const resolved = await resolveStatementPeriod(opts.request, opts.load);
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
    opts.load.tenantIds,
    asOf.year || fiscal.year || 0,
    parseStatementBudgetPick(url.searchParams)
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
    catalog: resolved.catalog,
  });
}

export async function loadStatementPackage(opts: {
  request: Request;
  load: import("./glScope").GlLoadScope;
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
  const resolved = await resolveStatementPeriod(opts.request, opts.load);
  const fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  const calendar = statementCalendarAsOf(resolved.period, resolved.query);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  const year = asOf.year || fiscal.year;
  const month = asOf.period || fiscal.month;
  const budget = await loadStatementBudget(opts.load.tenantIds, asOf.year || fiscal.year || 0, parseStatementBudgetPick(url.searchParams));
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
  // O/I/F map lives in CODER1_CASH_FLOW_ACTIVITY_MAP. Pass { groupMap } to override.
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
      catalog: resolved.catalog,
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
      catalog: resolved.catalog,
    }),
    cashFlow: cashFlow,
  };
}

export async function loadStatementMappingPage(opts: {
  request: Request;
  load: import("./glScope").GlLoadScope;
  tenantId?: string | null;
  kind: StatementKind;
}) {
  const resolved = await resolveStatementPeriod(opts.request, opts.load);
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: opts.kind,
  });
  const asOf = statementFiscalAsOf(resolved.period, resolved.query);
  const built = buildStatement({
    kind: opts.kind,
    periods: resolved.periods,
    year: asOf.year,
    month: asOf.month,
    mapping: saved.mapping,
    layout: saved.layout || undefined,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
  });
  return {
    kind: opts.kind,
    mapping: saved.mapping,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    definition: saved.layout || null,
    recon: built.recon,
    rows: annotateMappingRows(mappingCatalog(resolved.periods, opts.kind, saved.mapping), built),
    choices: layoutLineChoices(opts.kind, saved.layout),
  };
}

export async function loadAccountActivity(opts: {
  request: Request;
  load: import("./glScope").GlLoadScope;
  glNum: string;
}) {
  const resolved = await resolveStatementPeriod(opts.request, opts.load);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  return {
    glNum: opts.glNum,
    scope: scoped.scope,
    months: accountActivity(scoped.periods, opts.glNum),
  };
}

export async function loadStatementLineDrill(opts: {
  request: Request;
  load: import("./glScope").GlLoadScope;
  tenantId?: string | null;
  lineId: string;
  kind?: StatementKind;
}) {
  const built = await loadBuiltStatement({
    request: opts.request,
    load: opts.load,
    tenantId: opts.tenantId,
    kind: opts.kind,
  });
  const lineId = String(opts.lineId || "").trim();
  const line = built.lines.find(function (row) {
    return row.id === lineId;
  }) || null;
  const accounts = built.accounts.filter(function (row) {
    return row.lineId === lineId;
  });
  const resolved = await resolveStatementPeriod(opts.request, opts.load);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const glNums: string[] = [];
  for (let i = 0; i < accounts.length; i++) {
    if (glNums.indexOf(accounts[i].glNum) < 0) glNums.push(accounts[i].glNum);
  }
  return {
    kind: built.kind,
    title: built.title,
    asOf: built.asOf,
    layoutName: built.layoutName,
    scope: scoped.scope,
    line: line,
    accounts: accounts,
    months: lineActivity(scoped.periods, glNums),
  };
}
