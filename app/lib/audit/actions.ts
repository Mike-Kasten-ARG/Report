/**
 * Canonical audit `action` strings. API routes and Coder 2/3 PRs must use these
 * (or add a new key here) — do not invent ad-hoc strings at call sites.
 */
export const AUDIT_ACTIONS = {
  BRIEFING_SETTINGS_SAVE: "briefing.settings.save",
  BRIEFING_TEST_SEND: "briefing.test.send",
  USER_CREATE: "user.create",
  USER_PASSWORD_RESET: "user.password_reset",
  USER_ACTIVE_CHANGE: "user.active_change",
  USER_MEMBERSHIP_CHANGE: "user.membership_change",
  USER_MASTER_PASSWORD_RESET: "user.master_password_reset",
  EXPORT_DRILLDOWN: "export.drilldown",
  EXPORT_INVENTORY_SHORTS: "export.inventory_shorts",
  EXPORT_OPS_WAREHOUSE: "export.ops_warehouse",
  EXPORT_GL_RAW: "export.gl_raw",
  /** Coder 2 — GL Budgets import. See hooks.ts. */
  GL_BUDGETS_IMPORT: "gl.budgets.import",
  /** Coder 2 — GL budget settings writes. See hooks.ts. */
  GL_BUDGET_SETTINGS_SAVE: "gl.budget_settings.save",
  /** Coder 3 — per-tab permissions save. See hooks.ts. */
  TAB_PERMISSIONS_SAVE: "tab.permissions.save",
  WORKSPACE_THEME_CHANGE: "workspace.theme.change",
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "briefing.settings.save": "Morning Brief settings save",
  "briefing.test.send": "Morning Brief test send",
  "user.create": "User created",
  "user.password_reset": "Password reset",
  "user.active_change": "User active flag",
  "user.membership_change": "Role / tenant membership",
  "user.master_password_reset": "Seeded master password reset",
  "export.drilldown": "Drilldown Excel export",
  "export.inventory_shorts": "Inventory shorts export",
  "export.ops_warehouse": "Ops warehouse export",
  "export.gl_raw": "GL 24-month export",
  "gl.budgets.import": "GL Budgets import",
  "gl.budget_settings.save": "GL budget settings",
  "tab.permissions.save": "Tab permissions",
  "workspace.theme.change": "Workspace theme",
};

export const AUDIT_ACTION_OPTIONS: { value: string; label: string }[] = [
  { value: AUDIT_ACTIONS.BRIEFING_SETTINGS_SAVE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.BRIEFING_SETTINGS_SAVE] },
  { value: AUDIT_ACTIONS.BRIEFING_TEST_SEND, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.BRIEFING_TEST_SEND] },
  { value: AUDIT_ACTIONS.USER_CREATE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.USER_CREATE] },
  { value: AUDIT_ACTIONS.USER_PASSWORD_RESET, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.USER_PASSWORD_RESET] },
  { value: AUDIT_ACTIONS.USER_ACTIVE_CHANGE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.USER_ACTIVE_CHANGE] },
  { value: AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.USER_MEMBERSHIP_CHANGE] },
  { value: AUDIT_ACTIONS.USER_MASTER_PASSWORD_RESET, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.USER_MASTER_PASSWORD_RESET] },
  { value: AUDIT_ACTIONS.EXPORT_DRILLDOWN, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.EXPORT_DRILLDOWN] },
  { value: AUDIT_ACTIONS.EXPORT_INVENTORY_SHORTS, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.EXPORT_INVENTORY_SHORTS] },
  { value: AUDIT_ACTIONS.EXPORT_OPS_WAREHOUSE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.EXPORT_OPS_WAREHOUSE] },
  { value: AUDIT_ACTIONS.EXPORT_GL_RAW, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.EXPORT_GL_RAW] },
  { value: AUDIT_ACTIONS.GL_BUDGETS_IMPORT, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.GL_BUDGETS_IMPORT] },
  { value: AUDIT_ACTIONS.GL_BUDGET_SETTINGS_SAVE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.GL_BUDGET_SETTINGS_SAVE] },
  { value: AUDIT_ACTIONS.TAB_PERMISSIONS_SAVE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.TAB_PERMISSIONS_SAVE] },
  { value: AUDIT_ACTIONS.WORKSPACE_THEME_CHANGE, label: AUDIT_ACTION_LABELS[AUDIT_ACTIONS.WORKSPACE_THEME_CHANGE] },
];

export function auditActionLabel(action: string) {
  return AUDIT_ACTION_LABELS[action] || action;
}
