export const BUILDER_OPEN_KINDS = ["dashboard", "report"] as const;

export type BuilderOpenKind = (typeof BUILDER_OPEN_KINDS)[number];

export type BuilderOpenRow = {
  kind: BuilderOpenKind;
  itemId: string;
  openedAt: string;
};

export type BuilderOpenMap = Record<string, string>;

export const BUILDER_OPEN_IMPORT_MAX = 200;
export const REPORT_OPENED_STORAGE_KEY = "mcubed.report-opened.v1";
export const DASHBOARD_OPENED_STORAGE_KEY = "mcubed.dashboard-opened.v1";
