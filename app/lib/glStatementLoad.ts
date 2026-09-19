import {
  catalogReportingPeriods,
  parseFinancialReportScope,
  parseReportingPeriodQuery,
  resolveReportingPeriod,
  type ReportingPeriod,
} from "./financial-reporting";
import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { loadGlPeriods, type GlPeriod } from "./glLib";
import {
  accountActivity,
  buildStatement,
  emptyMapping,
  mappingCatalog,
  parseStatementKind,
  type BuiltStatement,
  type StatementKind,
  type StatementMapping,
} from "./glStatement";
import { parseStatementScope, resolveStatementScope } from "./glStatementScope";
import { loadActiveStatementLayout } from "./glStatement/store";

function resolveStatementPeriod(request: Request, periods: GlPeriod[]): {
  period: ReportingPeriod | null;
  year: number | null;
  month: number | null;
} {
  const query = parseReportingPeriodQuery(new URL(request.url).searchParams);
  const period = resolveReportingPeriod(catalogReportingPeriods(periods), query);
  return {
    period: period,
    year: period ? period.fiscalYear : query.fiscalYear,
    month: period ? period.fiscalPeriod : query.fiscalPeriod,
  };
}

function scopeFromRequest(request: Request, periods: GlPeriod[]) {
  const reportScope = parseFinancialReportScope(new URL(request.url).searchParams);
  return resolveStatementScope(parseStatementScope(reportScope.branch), periods);
}

async function loadLayoutMeta(tenantId: string | null | undefined, kind: StatementKind) {
  let mapping: StatementMapping = emptyMapping();
  let layoutName = "";
  let saved = false;
  if (tenantId) {
    try {
      const savedLayout = await loadActiveStatementLayout(tenantId, kind);
      if (savedLayout) {
        mapping = savedLayout.mapping;
        layoutName = savedLayout.name;
        saved = true;
      }
    } catch {
      mapping = emptyMapping();
    }
  }
  return { mapping: mapping, layoutName: layoutName, savedLayout: saved };
}

export async function loadBuiltStatement(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const kind = opts.kind || parseStatementKind(new URL(opts.request.url).searchParams.get("kind"));
  const layout = await loadLayoutMeta(opts.tenantId, kind);
  const hint = parseReportingPeriodQuery(new URL(opts.request.url).searchParams);
  const loaded = await loadGlPeriods(hint.fiscalYear, 3, opts.companyTag);
  const asOf = resolveStatementPeriod(opts.request, loaded.periods);
  const scoped = scopeFromRequest(opts.request, loaded.periods);
  return buildStatement({
    kind: kind,
    periods: scoped.periods,
    year: asOf.year,
    month: asOf.month,
    mapping: layout.mapping,
    layoutName: layout.layoutName,
    savedLayout: layout.savedLayout,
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
  const hint = parseReportingPeriodQuery(new URL(opts.request.url).searchParams);
  const loaded = await loadGlPeriods(hint.fiscalYear, 3, opts.companyTag);
  const asOf = resolveStatementPeriod(opts.request, loaded.periods);
  const scoped = scopeFromRequest(opts.request, loaded.periods);
  const year = asOf.year || loaded.pair.latest;
  const plLayout = await loadLayoutMeta(opts.tenantId, "pl");
  const bsLayout = await loadLayoutMeta(opts.tenantId, "bs");
  return {
    year: year,
    month: asOf.month,
    periodCount: scoped.periods.length,
    pl: buildStatement({
      kind: "pl",
      periods: scoped.periods,
      year: asOf.year,
      month: asOf.month,
      mapping: plLayout.mapping,
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.savedLayout,
      scope: scoped.scope,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: scoped.periods,
      year: asOf.year,
      month: asOf.month,
      mapping: bsLayout.mapping,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.savedLayout,
      scope: scoped.scope,
    }),
    cashFlow: buildCashFlowStatement(scoped.periods, year, asOf.month),
  };
}

export async function loadStatementMappingPage(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind: StatementKind;
}) {
  const hint = parseReportingPeriodQuery(new URL(opts.request.url).searchParams);
  const kind = opts.kind;
  const layout = await loadLayoutMeta(opts.tenantId, kind);
  const loaded = await loadGlPeriods(hint.fiscalYear, 3, opts.companyTag);
  return {
    kind: kind,
    mapping: layout.mapping,
    layoutName: layout.layoutName,
    savedLayout: layout.savedLayout,
    rows: mappingCatalog(loaded.periods, kind, layout.mapping),
  };
}

export async function loadAccountActivity(opts: {
  request: Request;
  companyTag: string | null;
  glNum: string;
}) {
  const hint = parseReportingPeriodQuery(new URL(opts.request.url).searchParams);
  const loaded = await loadGlPeriods(hint.fiscalYear, 3, opts.companyTag);
  const scoped = scopeFromRequest(opts.request, loaded.periods);
  return {
    glNum: opts.glNum,
    scope: scoped.scope,
    months: accountActivity(scoped.periods, opts.glNum),
  };
}
