/**
 * GL Budgets — import Excel/CSV + line → GL map (Coder 1, after period foundation).
 *
 * Barrel for later budget slices:
 *
 *   import {
 *     parseBudgetFile,
 *     mapCsvRows,
 *     loadBudgetImportMap,
 *     type GlBudgetLineMap,
 *     type SavedBudgetImportMap,
 *     type GlBudgetImportResult,
 *   } from "app/lib/glBudget";
 *
 * Amounts persist on `gl_budget` / `gl_budget_line`.
 * Column + line→GL maps persist on `gl_budget_import_map` (tenant-scoped).
 * Period numbers are fiscal 1-12 — same grain as ReportingPeriod.fiscalPeriod.
 * BI only. SELECT nte_glb / nte_gl_group. Never ALTER NTE_*.
 */

export type {
  GlBudgetHeader,
  GlBudgetImportCommit,
  GlBudgetImportIssue,
  GlBudgetImportIssueKind,
  GlBudgetImportLayout,
  GlBudgetImportMapping,
  GlBudgetImportResult,
  GlBudgetImportTarget,
  GlBudgetLine,
  GlBudgetLineActual,
  GlBudgetLineCandidate,
  GlBudgetLineMap,
  GlBudgetLineMapEntry,
  GlBudgetLineMatch,
  GlBudgetScope,
  GlBudgetScopeKind,
  GlBudgetStatus,
  GlBudgetVersionKind,
  SavedBudgetImportMap,
} from "./types";

export {
  GL_BUDGET_SCOPE_KINDS,
  GL_BUDGET_STATUSES,
  GL_BUDGET_VERSIONS,
  TEMPLATE_COLUMNS,
  TEMPLATE_CSV,
  TEMPLATE_WIDE_COLUMNS,
  TEMPLATE_WIDE_CSV,
} from "./types";

export type { CsvTable, ImportPreview, MapCsvOptions, ParsedImportRow } from "./csv";
export {
  applySavedColumnMapping,
  buildLineCandidates,
  classifyField,
  collapseValidRows,
  collectHeaderIssues,
  detectPeriodColumns,
  emptyLineMap,
  emptyMapping,
  guessMapping,
  lineMapKey,
  mapCsvRows,
  mappingReady,
  normalizeImportTable,
  parseCsv,
  parseFiscalYearValue,
  parsePeriodValue,
  readLineMap,
  suggestGlAccount,
  unpivotWideTable,
} from "./csv";

export { decodeBudgetFileBase64, mergeColumnMapping, parseBudgetFile } from "./parse";
export type { BudgetFileSource, ParsedBudgetFile } from "./parse";

export { isLegacyXlsBuffer, isXlsxBuffer, parseXlsxTable } from "./xlsx";

export {
  attachActuals,
  createGlBudget,
  createGlBudgetVersion,
  deleteGlBudget,
  findBudgetByNameYear,
  findOrCreateBudget,
  getGlBudget,
  listGlBudgetLines,
  listGlBudgets,
  loadBudgetImportMap,
  loadBudgetScopeCatalog,
  loadGlCatalog,
  saveBudgetImportMap,
  updateGlBudget,
  upsertBudgetLines,
} from "./store";
export type { BudgetScopeCatalog, GlCatalog, UpsertLine } from "./store";

export {
  ensureGlBudgetImportMapSchema,
  ensureGlBudgetSchema,
  glBudgetDbSetupError,
  glBudgetImportMapSetupError,
  glBudgetPrefsColumnsReady,
  glBudgetPrefsSetupError,
} from "./schema";
