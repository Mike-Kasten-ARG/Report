import { newId } from "./ids";
import { defaultMargins, normalizeMargins } from "./geometry";
import type {
  BlockBind,
  BlockType,
  ChartKind,
  ReportBlock,
  ReportDoc,
  ReportFooter,
  ReportHeader,
  ReportPage,
  TableColumnBind,
  ValueFormat,
} from "./types";

const BLOCK_TYPES: Record<string, boolean> = {
  kpi: true,
  chart: true,
  table: true,
  narrative: true,
  scorecard: true,
  image: true,
  spacer: true,
  divider: true,
  text: true,
};

const FORMATS: Record<string, boolean> = {
  money: true,
  pct: true,
  number: true,
  text: true,
  int: true,
};

function asText(value: unknown, fallback = "") {
  const text = String(value == null ? "" : value).trim();
  return text || fallback;
}

function formatOf(value: unknown, fallback: ValueFormat): ValueFormat {
  const text = String(value || "").trim();
  return FORMATS[text] ? (text as ValueFormat) : fallback;
}

function normalizeBind(raw: unknown): BlockBind | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const bind: BlockBind = {};
  if (Array.isArray(obj.kpis)) {
    const kpis: BlockBind["kpis"] = [];
    for (let i = 0; i < obj.kpis.length; i++) {
      const item = obj.kpis[i] as Record<string, unknown>;
      if (!item) continue;
      const path = asText(item.path);
      if (!path) continue;
      kpis.push({
        label: asText(item.label, "KPI").slice(0, 40),
        path: path.slice(0, 120),
        format: formatOf(item.format, "text"),
        hintPath: asText(item.hintPath).slice(0, 120) || undefined,
      });
    }
    if (kpis.length) bind.kpis = kpis.slice(0, 8);
  }
  if (obj.table && typeof obj.table === "object") {
    const table = obj.table as Record<string, unknown>;
    const columns: TableColumnBind[] = [];
    const rawCols = Array.isArray(table.columns) ? table.columns : [];
    for (let i = 0; i < rawCols.length; i++) {
      const col = rawCols[i] as Record<string, unknown>;
      const key = asText(col && col.key);
      if (!key) continue;
      columns.push({
        key: key.slice(0, 60),
        label: asText(col.label, key).slice(0, 40),
        format: col.format ? formatOf(col.format, "text") : undefined,
      });
    }
    if (columns.length) {
      bind.table = {
        rowsPath: asText(table.rowsPath, "").slice(0, 120),
        columns: columns.slice(0, 8),
        limit: Math.max(3, Math.min(20, Number(table.limit) || 12)),
      };
    }
  }
  if (obj.chart && typeof obj.chart === "object") {
    const chart = obj.chart as Record<string, unknown>;
    const xKey = asText(chart.xKey);
    const yKey = asText(chart.yKey);
    if (xKey && yKey) {
      const kind = String(chart.chartType || "bar") === "line" ? "line" : "bar";
      bind.chart = {
        rowsPath: asText(chart.rowsPath).slice(0, 120),
        xKey: xKey.slice(0, 60),
        yKey: yKey.slice(0, 60),
        chartType: kind as ChartKind,
        limit: Math.max(3, Math.min(16, Number(chart.limit) || 8)),
      };
    }
  }
  if (asText(obj.narrativePath)) bind.narrativePath = asText(obj.narrativePath).slice(0, 120);
  if (obj.scorecard && typeof obj.scorecard === "object") {
    const score = obj.scorecard as Record<string, unknown>;
    const gradePath = asText(score.gradePath);
    if (gradePath) {
      bind.scorecard = {
        gradePath: gradePath.slice(0, 120),
        scorePath: asText(score.scorePath).slice(0, 120) || undefined,
        labelPath: asText(score.labelPath).slice(0, 120) || undefined,
        metricsPath: asText(score.metricsPath).slice(0, 120) || undefined,
      };
    }
  }
  if (asText(obj.text)) bind.text = asText(obj.text).slice(0, 4000);
  if (Number.isFinite(Number(obj.height))) {
    bind.height = Math.max(6, Math.min(240, Number(obj.height)));
  }
  if (asText(obj.src)) bind.src = asText(obj.src).slice(0, 240);
  if (asText(obj.alt)) bind.alt = asText(obj.alt).slice(0, 80);
  return Object.keys(bind).length ? bind : undefined;
}

export function normalizeBlock(raw: unknown): ReportBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type || "").trim() as BlockType;
  if (!BLOCK_TYPES[type]) return null;
  const block: ReportBlock = {
    id: asText(obj.id) || newId(),
    type: type,
  };
  if (asText(obj.title)) block.title = asText(obj.title).slice(0, 80);
  if (asText(obj.tool)) block.tool = asText(obj.tool).slice(0, 80);
  if (obj.args && typeof obj.args === "object") {
    block.args = obj.args as Record<string, unknown>;
  }
  const bind = normalizeBind(obj.bind);
  if (bind) block.bind = bind;
  return block;
}

export function normalizePage(raw: unknown): ReportPage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const blocksIn = Array.isArray(obj.blocks) ? obj.blocks : [];
  const blocks: ReportBlock[] = [];
  for (let i = 0; i < blocksIn.length; i++) {
    const block = normalizeBlock(blocksIn[i]);
    if (block) blocks.push(block);
  }
  return { id: asText(obj.id) || newId(), blocks: blocks };
}

export function defaultHeader(): ReportHeader {
  return { showLogo: true, title: "Ask Mike BI Report", subtitle: "", showDate: true };
}

export function defaultFooter(): ReportFooter {
  return { left: "Ask Mike BI  ·  tenant-scoped  ·  Ask Mike grounded", showPageNumbers: true };
}

export function emptyDoc(): ReportDoc {
  return {
    pageSize: "letter",
    orientation: "portrait",
    margins: defaultMargins(),
    header: defaultHeader(),
    footer: defaultFooter(),
    pages: [{ id: newId(), blocks: [] }],
  };
}

const LIVE_BLOCK: Record<string, boolean> = {
  kpi: true,
  chart: true,
  table: true,
  narrative: true,
  scorecard: true,
};

export function listBlockTypes(doc: ReportDoc): string[] {
  const seen: string[] = [];
  for (let p = 0; p < doc.pages.length; p++) {
    const blocks = doc.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const type = blocks[i].type;
      if (seen.indexOf(type) < 0) seen.push(type);
    }
  }
  return seen;
}

export function isDraftDoc(doc: ReportDoc): boolean {
  for (let p = 0; p < doc.pages.length; p++) {
    const blocks = doc.pages[p].blocks;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (LIVE_BLOCK[block.type]) return false;
      if (block.type === "text" && asText(block.bind && block.bind.text)) return false;
      if (block.type === "image" && asText(block.bind && block.bind.src)) return false;
    }
  }
  return true;
}

export function normalizeDoc(raw: unknown): ReportDoc {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pagesIn = Array.isArray(obj.pages) ? obj.pages : [];
  const pages: ReportPage[] = [];
  for (let i = 0; i < pagesIn.length; i++) {
    const page = normalizePage(pagesIn[i]);
    if (page) pages.push(page);
  }
  const headerRaw = obj.header && typeof obj.header === "object" ? (obj.header as Record<string, unknown>) : {};
  const footerRaw = obj.footer && typeof obj.footer === "object" ? (obj.footer as Record<string, unknown>) : {};
  const templateId = asText(obj.templateId).slice(0, 60);
  const doc: ReportDoc = {
    pageSize: obj.pageSize === "a4" ? "a4" : "letter",
    orientation: obj.orientation === "landscape" ? "landscape" : "portrait",
    margins: normalizeMargins(obj.margins),
    header: {
      showLogo: headerRaw.showLogo !== false,
      title: asText(headerRaw.title, "Ask Mike BI Report").slice(0, 80),
      subtitle: asText(headerRaw.subtitle).slice(0, 120),
      showDate: headerRaw.showDate !== false,
    },
    footer: {
      left: asText(footerRaw.left, defaultFooter().left).slice(0, 120),
      showPageNumbers: footerRaw.showPageNumbers !== false,
    },
    pages: pages.length ? pages.slice(0, 8) : [{ id: newId(), blocks: [] }],
  };
  if (obj.archived === true) doc.archived = true;
  if (templateId) doc.templateId = templateId;
  return doc;
}
