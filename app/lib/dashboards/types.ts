import type { BlockBind } from "../reports/types";

export const DASHBOARD_SCOPES = ["user", "tenant"] as const;

export type DashboardScope = (typeof DASHBOARD_SCOPES)[number];

export const DASHBOARD_WIDGET_TYPES = ["kpi", "chart", "table", "text", "ask"] as const;

export type DashboardWidgetType = (typeof DASHBOARD_WIDGET_TYPES)[number];

export const DASHBOARD_WIDTHS = [3, 4, 6, 12] as const;

export type DashboardWidth = (typeof DASHBOARD_WIDTHS)[number];

export type DashboardAskMode = "normal" | "Predict";

export type DashboardAskLink = {
  id: string;
  name: string;
  prompt: string;
  mode: DashboardAskMode;
  savedPromptId?: string;
};

export type DashboardWidget = {
  id: string;
  type: DashboardWidgetType;
  title?: string;
  w: DashboardWidth;
  tool?: string;
  args?: Record<string, unknown>;
  bind?: BlockBind;
  text?: string;
  askPrompt?: string;
  askMode?: DashboardAskMode;
  savedPromptId?: string;
};

export type DashboardLayout = {
  widgets: DashboardWidget[];
  askLinks: DashboardAskLink[];
  /** Soft-delete. Stored on the layout JSON so we never ALTER mike_dashboards / NTE_*. */
  archived?: boolean;
  /** Starter used to create this copy — used to collapse template sprawl. */
  templateId?: string;
};

export type SavedDashboard = {
  id: string;
  tenantId: string;
  name: string;
  layout: DashboardLayout;
  scope: DashboardScope;
  pinned: boolean;
  createdBy: string | null;
  ownerUsername: string | null;
  mine: boolean;
  canWrite: boolean;
  createdAt: string;
  updatedAt: string;
  /** Read-only. Coder 2 persistence may stamp this; list hygiene never writes it. */
  lastOpenedAt?: string | null;
};

export type DashboardListItem = {
  id: string;
  name: string;
  scope: DashboardScope;
  pinned: boolean;
  widgetCount: number;
  askLinkCount: number;
  createdBy: string | null;
  ownerUsername: string | null;
  mine: boolean;
  canWrite: boolean;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
  draft: boolean;
  templateId: string | null;
  widgetTypes: string[];
  /**
   * Read-only sort hint. Coder 2 owns last-opened persistence
   * (GET /api/dashboard-builder/last-opened). List hygiene never writes this.
   */
  lastOpenedAt?: string | null;
};

export type DashboardTemplateMeta = {
  id: string;
  name: string;
  description: string;
  tools: string[];
};

export type DashboardFilters = {
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine: string;
  priceGroup: string;
};

export type ResolvedWidget = {
  ok: boolean;
  error?: string;
  data?: unknown;
  sources?: { label: string; href: string }[];
};

export type DashboardResolvedMap = Record<string, ResolvedWidget>;

export const DASHBOARD_NAME_MAX = 120;
export const DASHBOARD_LIST_MAX = 200;
export const DASHBOARD_WIDGET_MAX = 40;
export const DASHBOARD_ASK_LINK_MAX = 20;
