import type { GlBudgetScope, GlBudgetVersionKind } from "./prefs";

export const GL_BUDGET_STATUSES = ["draft", "active", "archived"] as const;
export type GlBudgetStatus = (typeof GL_BUDGET_STATUSES)[number];

export type { GlBudgetScope, GlBudgetScopeKind, GlBudgetVersionKind } from "./prefs";
export { GL_BUDGET_SCOPE_KINDS, GL_BUDGET_VERSIONS } from "./prefs";

export type GlBudgetHeader = {
  id: string;
  tenantId: string;
  name: string;
  fiscalYear: string;
  status: GlBudgetStatus;
  versionKind: GlBudgetVersionKind;
  scope: GlBudgetScope;
  createdAt: string | null;
  updatedAt: string | null;
  lineCount: number;
  totalAmount: number;
};

export type GlBudgetLine = {
  id: string;
  budgetId: string;
  tenantId: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  period: number;
  amount: number;
};

export type GlBudgetLineActual = GlBudgetLine & {
  actual: number;
  variance: number;
  variancePct: number | null;
  periodLabel: string;
};

export type GlBudgetImportMapping = {
  budgetName: string;
  fiscalYear: string;
  glNum: string;
  groupCode: string;
  field: string;
  fieldKind: "auto" | "account" | "group";
  glDesc: string;
  period: string;
  amount: string;
};

/** How a source line from the file was resolved onto the tenant GL catalog. */
export type GlBudgetLineMatch = "exact" | "alias" | "manual" | "unmapped";

/**
 * One imported line → GL account (or group) override.
 * Keyed by normalized source label from the file (account number, name, or mixed field).
 * Other budget slices should read this via `loadBudgetImportMap`.
 */
export type GlBudgetLineMapEntry = {
  sourceKey: string;
  sourceLabel: string;
  glNum: string;
  groupCode: string;
  glDesc: string;
  match: GlBudgetLineMatch;
};

export type GlBudgetLineMap = Record<string, GlBudgetLineMapEntry>;

export type GlBudgetImportLayout = "long" | "wide";

export type GlBudgetImportIssueKind = "header" | "unknown_account" | "duplicate" | "row";

export type GlBudgetImportIssue = {
  kind: GlBudgetImportIssueKind;
  message: string;
  rowNumber?: number;
  sourceKey?: string;
};

export type GlBudgetLineCandidate = {
  sourceKey: string;
  sourceLabel: string;
  rowCount: number;
  suggestedGlNum: string;
  suggestedGroupCode: string;
  suggestedGlDesc: string;
  match: GlBudgetLineMatch;
  mapped: boolean;
  unknown: boolean;
};

export type GlBudgetImportCommit = {
  budgetId: string;
  name: string;
  fiscalYear: string;
  upserted: number;
};

export type GlBudgetImportResult = {
  imported: GlBudgetImportCommit[];
  skippedErrors: number;
  skippedUnknown: number;
  duplicateCount: number;
  validCount: number;
  partial: boolean;
};

/** Tenant-saved column map + line→GL map. Consumed by later budget slices. */
export type SavedBudgetImportMap = {
  id: string;
  tenantId: string;
  name: string;
  columnMapping: GlBudgetImportMapping;
  lineMap: GlBudgetLineMap;
  updatedAt: string | null;
};

export type GlBudgetImportTarget = {
  budgetId: string;
  name: string;
  fiscalYear: string;
  status: GlBudgetStatus;
};

export const TEMPLATE_COLUMNS = [
  "budget_name",
  "fiscal_year",
  "gl_num",
  "group_code",
  "period",
  "amount",
] as const;

export const TEMPLATE_CSV =
  "budget_name,fiscal_year,gl_num,group_code,period,amount\n" +
  "FY2026 Operating,2026,4000-100,PSI,1,125000.00\n" +
  "FY2026 Operating,2026,4000-100,PSI,2,125000.00\n" +
  "FY2026 Operating,2026,,PAYROLL,1,80000.00\n";

export const TEMPLATE_WIDE_COLUMNS = [
  "budget_name",
  "fiscal_year",
  "gl_num",
  "group_code",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const TEMPLATE_WIDE_CSV =
  "budget_name,fiscal_year,gl_num,group_code,Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec\n" +
  "FY2026 Operating,2026,4000-100,PSI,125000,125000,125000,125000,125000,125000,125000,125000,125000,125000,125000,125000\n" +
  "FY2026 Operating,2026,,PAYROLL,80000,80000,80000,80000,80000,80000,80000,80000,80000,80000,80000,80000\n";
