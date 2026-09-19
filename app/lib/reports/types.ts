export const MIKES_REPORT_BUILDER_TAB_ID = "mikes-report-builder";

export type PageSize = "letter" | "a4";
export type PageOrientation = "portrait" | "landscape";
export type BlockType =
  | "kpi"
  | "chart"
  | "table"
  | "narrative"
  | "scorecard"
  | "image"
  | "spacer"
  | "divider"
  | "text";
export type ValueFormat = "money" | "pct" | "number" | "text" | "int";
export type ChartKind = "bar" | "line";

export type ReportMargins = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type KpiBind = {
  label: string;
  path: string;
  format: ValueFormat;
  hintPath?: string;
};

export type TableColumnBind = {
  key: string;
  label: string;
  format?: ValueFormat;
};

export type BlockBind = {
  kpis?: KpiBind[];
  table?: { rowsPath: string; columns: TableColumnBind[]; limit?: number };
  chart?: { rowsPath: string; xKey: string; yKey: string; chartType: ChartKind; limit?: number };
  narrativePath?: string;
  scorecard?: {
    gradePath: string;
    scorePath?: string;
    labelPath?: string;
    metricsPath?: string;
  };
  text?: string;
  height?: number;
  src?: string;
  alt?: string;
};

export type ReportBlock = {
  id: string;
  type: BlockType;
  title?: string;
  tool?: string;
  args?: Record<string, unknown>;
  bind?: BlockBind;
};

export type ReportPage = {
  id: string;
  blocks: ReportBlock[];
};

export type ReportHeader = {
  showLogo: boolean;
  title: string;
  subtitle: string;
  showDate: boolean;
};

export type ReportFooter = {
  left: string;
  showPageNumbers: boolean;
};

export type ReportDoc = {
  pageSize: PageSize;
  orientation: PageOrientation;
  margins: ReportMargins;
  header: ReportHeader;
  footer: ReportFooter;
  pages: ReportPage[];
  /** Soft-delete. Stored on the doc JSON so we never ALTER mike_reports / NTE_*. */
  archived?: boolean;
  /** Starter used to create this copy — used to collapse template sprawl. */
  templateId?: string;
};

export type SavedReport = {
  id: string;
  tenantId: string;
  name: string;
  doc: ReportDoc;
  /** Session user id of the owner. */
  createdBy: string | null;
  ownerUsername: string | null;
  /** Opt-in: other users in the same tenant may view/export. Default false. */
  shared: boolean;
  /** True when the signed-in user owns this row. */
  mine: boolean;
  createdAt: string;
  updatedAt: string;
  /** Tenant+user last open. Null until this viewer opens it. */
  lastOpenedAt: string | null;
};

export type ReportListItem = {
  id: string;
  name: string;
  updatedAt: string;
  createdAt: string;
  createdBy: string | null;
  ownerUsername: string | null;
  shared: boolean;
  mine: boolean;
  emailEnabled: boolean;
  pageCount: number;
  blockCount: number;
  archived: boolean;
  draft: boolean;
  templateId: string | null;
  blockTypes: string[];
  lastOpenedAt: string | null;
};

export type ReportSchedule = {
  recipients: string[];
  daysOfWeek: number[];
  sendTime: string;
  timezone: string;
  enabled: boolean;
  attachPdf: boolean;
  attachCsv: boolean;
  lastSentAt: string | null;
  lastError: string | null;
  lastSentLocalDate: string | null;
};

export type ReportTemplateMeta = {
  id: string;
  name: string;
  description: string;
  tools: string[];
};

export type ResolvedBlock = {
  ok: boolean;
  error?: string;
  data?: unknown;
  sources?: { label: string; href: string }[];
};

export type ResolvedMap = Record<string, ResolvedBlock>;

export type ReportFilters = {
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine: string;
  priceGroup: string;
};
