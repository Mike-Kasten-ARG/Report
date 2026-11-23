import { parseFinancialReportScope } from "./financial-reporting";
import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { fanOutCashFlowStatements, presentCombinedCashFlow } from "./glCashFlowCombined";
import { listGlBudgetLines, listGlBudgets } from "app/lib/glBudget";
import { glLoadScopeForBudget } from "./glScope";
import {
  parseStatementPeriodQuery,
  resolveStatementPeriod,
  statementCalendarAsOf,
  statementFiscalAsOf,
} from "./glStatement/periodAdapter";
import {
  accountActivity,
  buildStatement,
  filterDrillMonths,
  lineActivity,
  emptyMapping,
  annotateMappingRows,
  layoutLineChoices,
  mappingCatalog,
  parsePlColumnLayout,
  parseStatementKind,
  parseStatementBudgetPick,
  pickStatementBudget,
  resolvePlShowBudgets,
  type BuiltStatement,
  type StatementKind,
  type StatementLayout,
  type StatementMapping,
} from "./glStatement";
import { applyCashFlowLayout } from "./glStatementLayout";
import { parseStatementScope, resolveStatementScope, type ScopedPeriod } from "./glStatementScope";
import { loadStatementLayout, loadActiveStatementLayout } from "./glStatement/store";
import { resolveCombinedStatementLayout } from "./glStatementLayoutCombined";
import { loadCombinedStatementBudget } from "./glStatementBudgetCombined";
import { statementAsOfForColumns } from "./glStatementPeriod";
import type { GlLoadScope } from "./glScope";
import type { StatementLayoutKind } from "./glStatementLayout";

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
  return { mapping: mapping, layoutName: layoutName, saved: saved, layout: layout, source: saved ? "saved" as const : "default" as const };
}

async function resolveLayoutForLoad(opts: {
  request?: Request;
  load: GlLoadScope;
  kind: StatementLayoutKind;
}) {
  if (opts.load.mode === "combined" && opts.load.tenantIds.length > 1) {
    return resolveCombinedStatementLayout({ tenantIds: opts.load.tenantIds, kind: opts.kind });
  }
  if (opts.kind === "cf") {
    try {
      const layoutId = opts.request
        ? String(new URL(opts.request.url).searchParams.get("layout") || "").trim()
        : "";
      const row = layoutId
        ? await loadStatementLayout(opts.load.primaryId, layoutId)
        : await loadActiveStatementLayout(opts.load.primaryId, "cf");
      if (row && row.kind === "cf") {
        return {
          mapping: row.mapping,
          layout: row.definition,
          layoutName: row.name,
          saved: true,
          source: "saved" as const,
        };
      }
    } catch {
      /* default CF catalog */
    }
    return resolveCombinedStatementLayout({ tenantIds: [], kind: "cf" });
  }
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.load.primaryId,
    kind: opts.kind,
  });
  return {
    mapping: saved.mapping,
    layout: saved.layout,
    layoutName: saved.layoutName,
    saved: saved.saved,
    source: saved.saved ? ("saved" as const) : ("default" as const),
  };
}

function withLayoutAndBudget<T extends BuiltStatement>(
  built: T,
  layout: { source?: string; saved: boolean; layoutName: string },
  budget: Awaited<ReturnType<typeof loadCombinedStatementBudget>>
): T {
  built.layoutSource = layout.source === "union" || layout.source === "saved" || layout.source === "default" ? layout.source : layout.saved ? "saved" : "default";
  if (budget.missingBanner || (budget.missingTenants && budget.missingTenants.length)) {
    built.budget = Object.assign({}, built.budget, {
      missingBudgetTenants: budget.missingTenants,
      missingBudgetBanner: budget.missingBanner,
    });
  }
  if (budget.ownerOnly) {
    built.budget = Object.assign({}, built.budget, {
      ownerOnly: true,
      ownerTag: budget.sources[0] ? budget.sources[0].tag : null,
    });
  }
  return built;
}

/** Best-effort: missing/unreadable gl_budget must not break the statement. */
async function loadStatementBudget(
  load: GlLoadScope,
  fiscalYear: number,
  pick: string | null | ReturnType<typeof parseStatementBudgetPick>
) {
  return loadCombinedStatementBudget(load, fiscalYear, pick);
}

void pickStatementBudget;
void listGlBudgets;
void listGlBudgetLines;

export async function loadBuiltStatement(opts: {
  request: Request;
  load: import("./glScope").GlLoadScope;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const url = new URL(opts.request.url);
  const pick = parseStatementBudgetPick(url.searchParams);
  const query = parseStatementPeriodQuery(opts.request);
  let load = opts.load;
  const explicit = !!(pick && pick.budgetId);
  let budget = await loadStatementBudget(load, query.fiscalYear || 0, pick);
  if (budget.ownerOnly && budget.sources[0]) {
    load = glLoadScopeForBudget(opts.load, {
      tenantId: budget.sources[0].tenantId,
      scope: { company: budget.sources[0].tag },
    });
  }
  let resolved = await resolveStatementPeriod(opts.request, load);
  let fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  let asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  if (!explicit && !query.fiscalYear) {
    budget = await loadStatementBudget(load, asOf.year || fiscal.year || 0, pick);
  }
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const kind = opts.kind || parseStatementKind(url.searchParams.get("kind"));
  const columnLayout = parsePlColumnLayout(url.searchParams.get("colLayout"));
  const showBudgets =
    kind === "pl"
      ? resolvePlShowBudgets({
          kind: kind,
          columnLayout: columnLayout,
          budgetsParam: url.searchParams.get("budgets"),
        })
      : true;
  const saved = await resolveLayoutForLoad({
    request: opts.request,
    load: load,
    kind: kind,
  });
  return withLayoutAndBudget(
    buildStatement({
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
      columnLayout: columnLayout,
      showBudgets: showBudgets,
    }),
    saved,
    budget
  );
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
  const pick = parseStatementBudgetPick(url.searchParams);
  const query = parseStatementPeriodQuery(opts.request);
  let load = opts.load;
  const explicit = !!(pick && pick.budgetId);
  let budget = await loadStatementBudget(load, query.fiscalYear || 0, pick);
  if (budget.ownerOnly && budget.sources[0]) {
    load = glLoadScopeForBudget(opts.load, {
      tenantId: budget.sources[0].tenantId,
      scope: { company: budget.sources[0].tag },
    });
  }
  let resolved = await resolveStatementPeriod(opts.request, load);
  let fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  let calendar = statementCalendarAsOf(resolved.period, resolved.query);
  let asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  if (!explicit && !query.fiscalYear) {
    budget = await loadStatementBudget(load, asOf.year || fiscal.year || 0, pick);
  }
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const year = asOf.year || fiscal.year;
  const month = asOf.period || fiscal.month;
  const columnLayout = parsePlColumnLayout(url.searchParams.get("colLayout"));
  const showBudgets = resolvePlShowBudgets({
    kind: "pl",
    columnLayout: columnLayout,
    budgetsParam: url.searchParams.get("budgets"),
  });
  const plLayout = await resolveLayoutForLoad({
    request: opts.request,
    load: load,
    kind: "pl",
  });
  const bsLayout = await resolveLayoutForLoad({
    request: opts.request,
    load: load,
    kind: "bs",
  });
  const cfLayout = await resolveLayoutForLoad({
    request: opts.request,
    load: load,
    kind: "cf",
  });
  const cfYear = calendar.year || (resolved.catalog[0] && resolved.catalog[0].calendarYear);
  // O/I/F map lives in CODER1_CASH_FLOW_ACTIVITY_MAP. Pass { groupMap } to override.
  let cashFlow: CashFlowStatement | null = null;
  const cfCombined = opts.load.mode === "combined" && opts.load.tenantIds.length > 1 && !budget.ownerOnly;
  if (cfCombined && cfYear) {
    const fan = await fanOutCashFlowStatements({
      load: opts.load,
      queryFiscalYear: query.fiscalYear,
      layout: cfLayout.layout || null,
      loadSlice: async function (slice) {
        const one = await resolveStatementPeriod(opts.request, slice);
        const oneCal = statementCalendarAsOf(one.period, one.query);
        return {
          periods: scopeFromRequest(opts.request, one.periods).periods,
          year: oneCal.year || (one.catalog[0] && one.catalog[0].calendarYear) || null,
          month: oneCal.month,
          fiscalYear: one.period ? one.period.fiscalYear : query.fiscalYear,
        };
      },
    });
    cashFlow = fan.parts.length
      ? presentCombinedCashFlow(fan.parts, {
          partialBanner: fan.partialBanner,
          monthAlignBanner: fan.monthAlignBanner,
          missingTenants: fan.missingTenants,
          failedTenants: fan.failedTenants,
        })
      : null;
  } else {
    cashFlow = cfYear ? buildCashFlowStatement(scoped.periods, cfYear, calendar.month) : null;
    if (cashFlow && cfLayout.layout) {
      cashFlow = applyCashFlowLayout(cashFlow, cfLayout.layout);
    }
  }
  return {
    year: year,
    month: month,
    periodCount: scoped.periods.length,
    pl: withLayoutAndBudget(
      buildStatement({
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
        columnLayout: columnLayout,
        showBudgets: showBudgets,
      }),
      plLayout,
      budget
    ),
    bs: withLayoutAndBudget(
      buildStatement({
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
      bsLayout,
      budget
    ),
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
  const saved = await resolveLayoutForLoad({
    request: opts.request,
    load: opts.load,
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
  const url = new URL(opts.request.url);
  const asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  const columnLayout = parsePlColumnLayout(url.searchParams.get("colLayout"));
  const trailing = columnLayout === "trailing";
  const col = trailing ? String(url.searchParams.get("col") || "").trim() : "";
  const months = filterDrillMonths(accountActivity(scoped.periods, opts.glNum), {
    kind: parseStatementKind(url.searchParams.get("kind")),
    columnLayout: columnLayout,
    col: trailing ? col : null,
    asOf: asOf,
  });
  return {
    glNum: opts.glNum,
    scope: scoped.scope,
    months: months,
    columnLayout: columnLayout,
    col: col || null,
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
  const url = new URL(opts.request.url);
  const trailing = parsePlColumnLayout(built.columnLayout) === "trailing";
  const col = trailing ? String(url.searchParams.get("col") || "").trim() : "";
  return {
    kind: built.kind,
    title: built.title,
    asOf: built.asOf,
    layoutName: built.layoutName,
    scope: scoped.scope,
    line: line,
    accounts: accounts,
    months: filterDrillMonths(lineActivity(scoped.periods, glNums), {
      kind: built.kind,
      columnLayout: built.columnLayout,
      col: trailing ? col : null,
      asOf: built.asOf,
    }),
    columnLayout: built.columnLayout,
    showBudgets: built.showBudgets,
    col: col || null,
  };
}
