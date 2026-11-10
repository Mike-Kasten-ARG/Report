/**
 * Period data layer. SELECT-only via existing `loadGlPeriods` / statement builders.
 * Never ALTER NTE_*. Tenant mapping is the same store as formatted P&L / BS.
 */

import { buildCashFlowStatement } from "../glCashFlow";
import { fanOutCashFlowStatements, presentCombinedCashFlow } from "../glCashFlowCombined";
import { loadGlPeriods, periodsForCombinedView, type GlPeriod } from "../glLib";
import type { GlLoadScope } from "../glScope";
import { buildStatement, emptyMapping, periodYear, type StatementMapping } from "../glStatement";
import { applyCashFlowLayout, type StatementLayoutDefinition, type StatementLayoutKind } from "../glStatementLayout";
import { resolveCombinedStatementLayout } from "../glStatementLayoutCombined";
import { loadActiveStatementLayout } from "../glStatement/store";
import { CASH_FLOW_REPORT_COLUMNS, FINANCIAL_REPORT_COLUMNS, cashFlowToReport, packageHeadlines, statementToReport } from "./columns";
import { parseStatementScope, resolveStatementScope } from "../glStatementScope";
import { catalogReportingPeriods, consolidatedReportScope, resolveReportingPeriod } from "./period";
import type { FinancialReportingPackage, FinancialReportScope, ReportingPeriod, ReportingPeriodQuery } from "./types";

async function loadMapping(
  load: GlLoadScope,
  tenantId: string | null | undefined,
  kind: StatementLayoutKind
): Promise<{
  mapping: StatementMapping;
  layoutName: string;
  savedLayout: boolean;
  layout?: StatementLayoutDefinition;
}> {
  if (load.mode === "combined" && load.tenantIds.length > 1) {
    const merged = await resolveCombinedStatementLayout({ tenantIds: load.tenantIds, kind: kind });
    return {
      mapping: merged.mapping,
      layoutName: merged.layoutName,
      savedLayout: merged.saved,
      layout: merged.layout,
    };
  }
  if (!tenantId) return { mapping: emptyMapping(), layoutName: "", savedLayout: false };
  try {
    const saved = await loadActiveStatementLayout(tenantId, kind);
    if (saved) {
      return {
        mapping: saved.mapping,
        layoutName: saved.name,
        savedLayout: true,
        layout: saved.definition,
      };
    }
  } catch {
    return { mapping: emptyMapping(), layoutName: "", savedLayout: false };
  }
  return { mapping: emptyMapping(), layoutName: "", savedLayout: false };
}

function fiscalYearsCovered(periods: GlPeriod[]) {
  const years: number[] = [];
  for (let i = 0; i < periods.length; i++) {
    const y = periodYear(periods[i]);
    if (y && years.indexOf(y) < 0) years.push(y);
  }
  return years;
}

function coversFiscalWindow(periods: GlPeriod[], fiscalYear: number) {
  const years = fiscalYearsCovered(periods);
  return years.indexOf(fiscalYear) >= 0 && years.indexOf(fiscalYear - 1) >= 0;
}

export async function loadGlPeriodsForReporting(
  scope: GlLoadScope,
  hintYear: number | null
) {
  const first = await loadGlPeriods(hintYear, 4, scope);
  return first;
}

async function periodsForResolved(
  scope: GlLoadScope,
  loaded: Awaited<ReturnType<typeof loadGlPeriods>>,
  period: ReportingPeriod
) {
  if (coversFiscalWindow(loaded.periods, period.fiscalYear)) return loaded.periods;
  const again = await loadGlPeriods(period.fiscalYear, 3, scope);
  return again.periods;
}

export function emptyFinancialReportingPackage(
  catalog: ReportingPeriod[] = [],
  scope: FinancialReportScope = consolidatedReportScope()
): FinancialReportingPackage {
  return {
    period: null,
    scope: scope,
    catalog: catalog,
    columns: FINANCIAL_REPORT_COLUMNS,
    cashFlowColumns: CASH_FLOW_REPORT_COLUMNS,
    headlines: [],
    statements: { pl: null, bs: null, cf: null },
  };
}

/**
 * Pull statement numbers for the selected period from existing GL tables.
 * P&L/BS use fiscal year + period; cash flow uses the calendar close month
 * (same split as `/api/gl/statements` vs `/api/gl/cash-flow`).
 */
export async function loadFinancialReportingPackage(opts: {
  load: GlLoadScope;
  tenantId?: string | null;
  query: ReportingPeriodQuery;
  scope?: FinancialReportScope;
}): Promise<FinancialReportingPackage> {
  const scope = opts.scope || consolidatedReportScope();
  const loaded = await loadGlPeriodsForReporting(opts.load, opts.query.fiscalYear);
  const catalog = catalogReportingPeriods(loaded.periods);
  const period = resolveReportingPeriod(catalog, opts.query, { periods: loaded.periods });
  if (!period) return emptyFinancialReportingPackage(catalog, scope);

  const periods = periodsForCombinedView(
    await periodsForResolved(opts.load, loaded, period),
    opts.load.mode
  );
  const scoped = resolveStatementScope(parseStatementScope(scope.branch), periods);
  const packScope: FinancialReportScope = {
    kind: scoped.scope.kind,
    branch: scoped.scope.branch || "",
  };
  const plMap = await loadMapping(opts.load, opts.tenantId, "pl");
  const bsMap = await loadMapping(opts.load, opts.tenantId, "bs");
  const cfMap = await loadMapping(opts.load, opts.tenantId, "cf");

  const plBuilt = buildStatement({
    kind: "pl",
    periods: scoped.periods,
    year: period.fiscalYear,
    month: period.fiscalPeriod,
    mapping: plMap.mapping,
    layout: plMap.layout,
    layoutName: plMap.layoutName,
    savedLayout: plMap.savedLayout,
    scope: scoped.scope,
  });
  const bsBuilt = buildStatement({
    kind: "bs",
    periods: scoped.periods,
    year: period.fiscalYear,
    month: period.fiscalPeriod,
    mapping: bsMap.mapping,
    layout: bsMap.layout,
    layoutName: bsMap.layoutName,
    savedLayout: bsMap.savedLayout,
    scope: scoped.scope,
  });
  // O/I/F map lives in CODER1_CASH_FLOW_ACTIVITY_MAP. Pass { groupMap } to override.
  let cfBuilt = null;
  if (opts.load.mode === "combined" && opts.load.tenantIds.length > 1) {
    const fan = await fanOutCashFlowStatements({
      load: opts.load,
      queryFiscalYear: opts.query.fiscalYear,
      layout: cfMap.layout || null,
      loadSlice: async function (slice) {
        const loadedOne = await loadGlPeriodsForReporting(slice, opts.query.fiscalYear);
        const catalog = catalogReportingPeriods(loadedOne.periods);
        const onePeriod = resolveReportingPeriod(catalog, opts.query, { periods: loadedOne.periods });
        const onePeriods = onePeriod
          ? await periodsForResolved(slice, loadedOne, onePeriod)
          : loadedOne.periods;
        return {
          periods: resolveStatementScope(parseStatementScope(scope.branch), onePeriods).periods,
          year: onePeriod ? onePeriod.calendarYear : period.calendarYear,
          month: onePeriod ? onePeriod.calendarMonth : period.calendarMonth,
          fiscalYear: onePeriod ? onePeriod.fiscalYear : opts.query.fiscalYear,
        };
      },
    });
    cfBuilt = fan.parts.length
      ? presentCombinedCashFlow(fan.parts, {
          partialBanner: fan.partialBanner,
          monthAlignBanner: fan.monthAlignBanner,
          missingTenants: fan.missingTenants,
          failedTenants: fan.failedTenants,
        })
      : null;
  } else {
    cfBuilt = buildCashFlowStatement(scoped.periods, period.calendarYear, period.calendarMonth);
    if (cfBuilt && cfMap.layout) {
      cfBuilt = applyCashFlowLayout(cfBuilt, cfMap.layout);
    }
  }

  const pl = statementToReport(plBuilt, period);
  const bs = statementToReport(bsBuilt, period);
  const cf = cfBuilt ? cashFlowToReport(cfBuilt, period) : null;

  return {
    period: period,
    scope: packScope,
    catalog: catalog,
    columns: FINANCIAL_REPORT_COLUMNS,
    cashFlowColumns: CASH_FLOW_REPORT_COLUMNS,
    headlines: packageHeadlines({ pl: pl, bs: bs, cf: cf }),
    statements: { pl: pl, bs: bs, cf: cf },
  };
}
