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
