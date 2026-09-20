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
import { loadActiveStatementLayout, loadStatementLayout } from "./glStatement/store";
import { statementAsOfForColumns } from "./glStatementPeriod";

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
  pick: string | null | ReturnType<typeof parseStatementBudgetPick>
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
  const kind = opts.kind || parseStatementKind(url.searchParams.get("kind"));
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: kind,
  });
  const budget = await loadStatementBudget(
    opts.tenantId,
    asOf.year || fiscal.year || 0,
    parseStatementBudgetPick(url.searchParams)
  );
  return buildStatement({
    kind: kind,
    periods: resolved.periods,
    year: asOf.year || fiscal.year,
    month: asOf.period || fiscal.month,
    mapping: saved.mapping,
    layout: saved.layout,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    budgetLines: budget.lines,
    budgetName: budget.name,
    budgetId: budget.id,
    catalog: resolved.catalog,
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
  const asOf = statementAsOfForColumns(resolved.periods, url.searchParams);
  const year = asOf.year || fiscal.year;
  const month = asOf.period || fiscal.month;
  const budget = await loadStatementBudget(opts.tenantId, asOf.year || fiscal.year || 0, parseStatementBudgetPick(url.searchParams));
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
  let cashFlow = cfYear ? buildCashFlowStatement(resolved.periods, cfYear, calendar.month) : null;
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
    periodCount: resolved.periods.length,
    pl: buildStatement({
      kind: "pl",
      periods: resolved.periods,
      year: year,
      month: month,
      mapping: plLayout.mapping,
      layout: plLayout.layout,
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.saved,
      budgetLines: budget.lines,
      budgetName: budget.name,
      budgetId: budget.id,
      catalog: resolved.catalog,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: resolved.periods,
      year: year,
      month: month,
      mapping: bsLayout.mapping,
      layout: bsLayout.layout,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.saved,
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
  companyTag: string | null;
  glNum: string;
}) {
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  return {
    glNum: opts.glNum,
    months: accountActivity(resolved.periods, opts.glNum),
  };
}
