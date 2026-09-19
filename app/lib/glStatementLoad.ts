import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { loadGlPeriods, parseGlQuery } from "./glStatement/periodAdapter";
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
import { loadActiveStatementLayout, loadStatementLayout } from "./glStatement/store";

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
  const q = parseGlQuery(opts.request);
  const kind = opts.kind || parseStatementKind(new URL(opts.request.url).searchParams.get("kind"));
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: kind,
  });
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return buildStatement({
    kind: kind,
    periods: loaded.periods,
    year: q.year,
    month: q.month,
    mapping: saved.mapping,
    layout: saved.layout,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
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
  const q = parseGlQuery(opts.request);
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  const year = q.year || loaded.pair.latest;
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
  let cashFlow = buildCashFlowStatement(loaded.periods, year, q.month);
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
    month: q.month,
    periodCount: loaded.periods.length,
    pl: buildStatement({
      kind: "pl",
      periods: loaded.periods,
      year: q.year,
      month: q.month,
      mapping: plLayout.mapping,
      layout: plLayout.layout,
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.saved,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: loaded.periods,
      year: q.year,
      month: q.month,
      mapping: bsLayout.mapping,
      layout: bsLayout.layout,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.saved,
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
  const q = parseGlQuery(opts.request);
  const saved = await resolveSavedLayout({
    request: opts.request,
    tenantId: opts.tenantId,
    kind: opts.kind,
  });
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return {
    kind: opts.kind,
    mapping: saved.mapping,
    layoutName: saved.layoutName,
    savedLayout: saved.saved,
    definition: saved.layout || null,
    rows: mappingCatalog(loaded.periods, opts.kind, saved.mapping),
    choices: layoutLineChoices(opts.kind, saved.layout),
  };
}

export async function loadAccountActivity(opts: {
  request: Request;
  companyTag: string | null;
  glNum: string;
}) {
  const q = parseGlQuery(opts.request);
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return {
    glNum: opts.glNum,
    months: accountActivity(loaded.periods, opts.glNum),
  };
}
