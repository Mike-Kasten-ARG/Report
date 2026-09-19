import { parseFinancialReportScope } from "./financial-reporting";
import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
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
  type BuiltStatement,
  type StatementKind,
  type StatementLayout,
  type StatementMapping,
} from "./glStatement";
import { applyCashFlowLayout } from "./glStatementLayout";
import { parseStatementScope, resolveStatementScope, type ScopedPeriod } from "./glStatementScope";
import { loadActiveStatementLayout, loadStatementLayout } from "./glStatement/store";

function scopeFromRequest(request: Request, periods: ScopedPeriod[]) {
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

export async function loadBuiltStatement(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const asOf = statementFiscalAsOf(resolved.period, resolved.query);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const kind = opts.kind || parseStatementKind(new URL(opts.request.url).searchParams.get("kind"));
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: kind,
  });
  return buildStatement({
    kind: kind,
    periods: scoped.periods,
    year: asOf.year,
    month: asOf.month,
    mapping: saved.mapping,
    layout: saved.layout,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    scope: scoped.scope,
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
  const resolved = await resolveStatementPeriod(opts.request, opts.companyTag);
  const fiscal = statementFiscalAsOf(resolved.period, resolved.query);
  const calendar = statementCalendarAsOf(resolved.period, resolved.query);
  const scoped = scopeFromRequest(opts.request, resolved.periods);
  const year = fiscal.year;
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
    month: fiscal.month,
    periodCount: scoped.periods.length,
    pl: buildStatement({
      kind: "pl",
      periods: scoped.periods,
      year: fiscal.year,
      month: fiscal.month,
      mapping: plLayout.mapping,
      layout: plLayout.layout,
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.saved,
      scope: scoped.scope,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: scoped.periods,
      year: fiscal.year,
      month: fiscal.month,
      mapping: bsLayout.mapping,
      layout: bsLayout.layout,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.saved,
      scope: scoped.scope,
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
