import { buildCashFlowStatement, type CashFlowStatement } from "./glCashFlow";
import { loadGlPeriods, parseGlQuery } from "./glLib";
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
import { loadActiveStatementLayout } from "./glStatement/store";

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
  const q = parseGlQuery(opts.request);
  const kind = opts.kind || parseStatementKind(new URL(opts.request.url).searchParams.get("kind"));
  const layout = await loadLayoutMeta(opts.tenantId, kind);
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return buildStatement({
    kind: kind,
    periods: loaded.periods,
    year: q.year,
    month: q.month,
    mapping: layout.mapping,
    layoutName: layout.layoutName,
    savedLayout: layout.savedLayout,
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
  const plLayout = await loadLayoutMeta(opts.tenantId, "pl");
  const bsLayout = await loadLayoutMeta(opts.tenantId, "bs");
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
      layoutName: plLayout.layoutName,
      savedLayout: plLayout.savedLayout,
    }),
    bs: buildStatement({
      kind: "bs",
      periods: loaded.periods,
      year: q.year,
      month: q.month,
      mapping: bsLayout.mapping,
      layoutName: bsLayout.layoutName,
      savedLayout: bsLayout.savedLayout,
    }),
    cashFlow: buildCashFlowStatement(loaded.periods, year, q.month),
  };
}

export async function loadStatementMappingPage(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind: StatementKind;
}) {
  const q = parseGlQuery(opts.request);
  const kind = opts.kind;
  const layout = await loadLayoutMeta(opts.tenantId, kind);
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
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
  const q = parseGlQuery(opts.request);
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return {
    glNum: opts.glNum,
    months: accountActivity(loaded.periods, opts.glNum),
  };
}
