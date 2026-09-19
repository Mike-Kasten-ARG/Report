import { loadGlPeriods, parseGlQuery } from "./glLib";
import {
  accountActivity,
  buildStatement,
  emptyMapping,
  annotateMappingRows,
  mappingCatalog,
  parseStatementKind,
  type BuiltStatement,
  type StatementKind,
  type StatementMapping,
} from "./glStatement";
import { loadActiveStatementLayout } from "./glStatement/store";

export async function loadBuiltStatement(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind?: StatementKind;
}): Promise<BuiltStatement> {
  const q = parseGlQuery(opts.request);
  const kind = opts.kind || parseStatementKind(new URL(opts.request.url).searchParams.get("kind"));
  let mapping: StatementMapping = emptyMapping();
  let layoutName = "";
  let saved = false;
  if (opts.tenantId) {
    try {
      const savedLayout = await loadActiveStatementLayout(opts.tenantId, kind);
      if (savedLayout) {
        mapping = savedLayout.mapping;
        layoutName = savedLayout.name;
        saved = true;
      }
    } catch {
      mapping = emptyMapping();
    }
  }
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  return buildStatement({
    kind: kind,
    periods: loaded.periods,
    year: q.year,
    month: q.month,
    mapping: mapping,
    layoutName: layoutName,
    savedLayout: saved,
  });
}

export async function loadStatementMappingPage(opts: {
  request: Request;
  companyTag: string | null;
  tenantId?: string | null;
  kind: StatementKind;
}) {
  const q = parseGlQuery(opts.request);
  let mapping = emptyMapping();
  let layoutName = "";
  let saved = false;
  const kind = opts.kind;
  if (opts.tenantId) {
    try {
      const savedLayout = await loadActiveStatementLayout(opts.tenantId, kind);
      if (savedLayout) {
        mapping = savedLayout.mapping;
        layoutName = savedLayout.name;
        saved = true;
      }
    } catch {
      mapping = emptyMapping();
    }
  }
  const loaded = await loadGlPeriods(q.year, 3, opts.companyTag);
  const built = buildStatement({
    kind: kind,
    periods: loaded.periods,
    year: q.year,
    month: q.month,
    mapping: mapping,
    layoutName: layoutName,
    savedLayout: saved,
  });
  return {
    kind: kind,
    mapping: mapping,
    layoutName: layoutName,
    savedLayout: saved,
    recon: built.recon,
    rows: annotateMappingRows(mappingCatalog(loaded.periods, kind, mapping), built),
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
