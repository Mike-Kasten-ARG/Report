import { displayLabel } from "../displayCell";
import {
  asOfLabel,
  asRows,
  formatScorecardMetric,
  formatScoreCompareCaption,
  formatValue,
  getPath,
  scoreMetricLabel,
  todayLabel,
} from "./format";
import { normalizeMargins, pageBoxFromDoc } from "./geometry";
import type {
  ReportBlock,
  ReportDoc,
  ReportFilters,
  ResolvedMap,
  TableColumnBind,
} from "./types";

export type PaperTheme = {
  paper: string;
  ink: string;
  muted: string;
  rule: string;
  accent: string;
  card: string;
  gold: string;
};

export const PAPER_THEME: PaperTheme = {
  paper: "#f6efe2",
  ink: "#1b140c",
  muted: "#6d5d4b",
  rule: "#cbb892",
  accent: "#8b1e3f",
  card: "#fffaf1",
  gold: "#b8860b",
};

export type LaidText = {
  kind: "text";
  x: number;
  y: number;
  w: number;
  text: string;
  size: number;
  bold?: boolean;
  color: string;
  align?: "left" | "right" | "center";
};

export type LaidRect = {
  kind: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  radius?: number;
};

export type LaidLine = {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
};

export type LaidImage = {
  kind: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
};

export type LaidItem = LaidText | LaidRect | LaidLine | LaidImage;

export type LaidOutPage = {
  width: number;
  height: number;
  pageNumber: number;
  pageCount: number;
  items: LaidItem[];
};

/** Toolbar copy shown next to Export PDF so Letter overflow is visible before download. */
export function exportPageCountLabel(pageCount: number, pageSize?: string, orientation?: string) {
  const n = Math.max(0, Math.floor(Number(pageCount) || 0));
  const pages = n === 1 ? "1 page" : n + " pages";
  const size = pageSize === "a4" ? "A4" : pageSize === "letter" ? "Letter" : "";
  const ori = orientation === "landscape" ? "landscape" : orientation === "portrait" ? "portrait" : "";
  if (size && ori) return pages + " · " + size + " " + ori;
  return pages;
}

function isExecutiveOnePager(doc: ReportDoc) {
  return doc.templateId === "executive-one-pager";
}

function wrap(text: string, maxChars: number) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return [""];
  const words = raw.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = words[i];
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function charsFor(width: number, size: number) {
  return Math.max(12, Math.floor(width / (size * 0.62)));
}

function sectionHeading(line: string) {
  const text = line.trim();
  if (/^drivers$/i.test(text)) return "What's driving it";
  if (/^actions$/i.test(text)) return "Do this morning";
  return "";
}

function narrativeBlocks(text: string) {
  const raw = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return [{ title: "", lines: ["Still reading the latest figures."] }];
  const blocks: { title: string; lines: string[] }[] = [];
  const rows = raw.split("\n");
  let current = { title: "", lines: [] as string[] };
  function push() {
    if (!current.title && !current.lines.length) return;
    blocks.push(current);
    current = { title: "", lines: [] };
  }
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i].trim();
    if (!line) {
      push();
      continue;
    }
    const heading = sectionHeading(line);
    if (heading) {
      push();
      current = { title: heading, lines: [] };
      continue;
    }
    current.lines.push(line.replace(/^[•\-]\s*/, "").replace(/^\d+\)\s*/, ""));
  }
  push();
  return blocks.length ? blocks : [{ title: "", lines: [raw] }];
}

type Cursor = {
  x: number;
  y: number;
  width: number;
  bottom: number;
  pageWidth: number;
  pageHeight: number;
  items: LaidItem[];
  pages: LaidOutPage[];
  headerH: number;
  footerH: number;
  margins: { top: number; right: number; bottom: number; left: number };
  doc: ReportDoc;
  filters: ReportFilters;
  compact: boolean;
};

function pushPage(cur: Cursor) {
  cur.pages.push({
    width: cur.pageWidth,
    height: cur.pageHeight,
    pageNumber: cur.pages.length + 1,
    pageCount: 0,
    items: cur.items,
  });
  cur.items = [];
}

function ensureRoom(cur: Cursor, need: number) {
  if (cur.y + need <= cur.bottom) return;
  drawChrome(cur, false);
  pushPage(cur);
  cur.y = cur.margins.top;
  drawChrome(cur, true);
  cur.y = cur.margins.top + cur.headerH + 8;
}

function drawSeal(items: LaidItem[], x: number, y: number, size: number) {
  const theme = PAPER_THEME;
  items.push({ kind: "rect", x: x, y: y, w: size, h: size, stroke: theme.gold, fill: theme.card, radius: size / 2 });
  items.push({
    kind: "rect",
    x: x + 3,
    y: y + 3,
    w: size - 6,
    h: size - 6,
    stroke: theme.accent,
    radius: (size - 6) / 2,
  });
  items.push({
    kind: "text",
    x: x,
    y: y + size * 0.38,
    w: size,
    text: "M3",
    size: size * 0.32,
    bold: true,
    color: theme.accent,
    align: "center",
  });
}

function drawChrome(cur: Cursor, header: boolean) {
  const theme = PAPER_THEME;
  const m = cur.margins;
  if (header) {
    cur.items.push({ kind: "rect", x: 0, y: 0, w: cur.pageWidth, h: cur.pageHeight, fill: theme.paper });
    if (cur.doc.header.showLogo) {
      drawSeal(cur.items, m.left, m.top, 28);
      cur.items.push({
        kind: "image",
        x: m.left,
        y: m.top,
        w: 28,
        h: 28,
        src: "/ask-mike-bi-icon.png",
      });
    }
    const titleX = cur.doc.header.showLogo ? m.left + 36 : m.left;
    cur.items.push({
      kind: "text",
      x: titleX,
      y: m.top + 2,
      w: cur.width - (cur.doc.header.showLogo ? 36 : 0),
      text: cur.doc.header.title || "Ask Mike BI Report",
      size: 14,
      bold: true,
      color: theme.ink,
    });
    const subBits: string[] = [];
    if (cur.doc.header.subtitle) subBits.push(cur.doc.header.subtitle);
    if (cur.doc.header.showDate) subBits.push("As of " + asOfLabel(cur.filters) + " · printed " + todayLabel());
    if (subBits.length) {
      cur.items.push({
        kind: "text",
        x: titleX,
        y: m.top + 18,
        w: cur.width - (cur.doc.header.showLogo ? 36 : 0),
        text: subBits.join("  ·  "),
        size: 8,
        color: theme.muted,
      });
    }
    cur.items.push({
      kind: "line",
      x1: m.left,
      y1: m.top + cur.headerH - 4,
      x2: cur.pageWidth - m.right,
      y2: m.top + cur.headerH - 4,
      color: theme.gold,
      width: 1.2,
    });
  } else {
    const fy = cur.pageHeight - m.bottom - 4;
    cur.items.push({
      kind: "line",
      x1: m.left,
      y1: fy - 12,
      x2: cur.pageWidth - m.right,
      y2: fy - 12,
      color: theme.rule,
    });
    cur.items.push({
      kind: "text",
      x: m.left,
      y: fy - 2,
      w: cur.width * 0.7,
      text: cur.doc.footer.left || "Ask Mike BI",
      size: 7,
      color: theme.muted,
    });
    if (cur.doc.footer.showPageNumbers) {
      cur.items.push({
        kind: "text",
        x: m.left,
        y: fy - 2,
        w: cur.width,
        text: "",
        size: 7,
        color: theme.muted,
        align: "right",
      });
    }
  }
}

function titleBlock(cur: Cursor, title?: string) {
  const label = displayLabel(title, "");
  if (!title || label === "Column") return;
  const step = cur.compact ? 10 : 12;
  ensureRoom(cur, step + 4);
  cur.items.push({
    kind: "text",
    x: cur.x,
    y: cur.y,
    w: cur.width,
    text: title.toUpperCase(),
    size: 8,
    bold: true,
    color: PAPER_THEME.accent,
  });
  cur.y += step;
}

function resolvedData(block: ReportBlock, resolved: ResolvedMap) {
  const hit = resolved[block.id];
  if (!hit) return { ok: true, data: null as unknown, error: "" };
  return { ok: hit.ok, data: hit.data, error: hit.error || "" };
}

function layoutKpi(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  const kpis = (block.bind && block.bind.kpis) || [];
  if (!kpis.length) return;
  titleBlock(cur, block.title);
  const cols = Math.min(kpis.length, cur.width > 700 ? 4 : 3);
  const gap = cur.compact ? 4 : 6;
  const cardW = (cur.width - gap * (cols - 1)) / cols;
  const cardH = cur.compact ? 36 : 44;
  const rows = Math.ceil(kpis.length / cols);
  ensureRoom(cur, rows * (cardH + gap));
  const { data, ok, error } = resolvedData(block, resolved);
  for (let i = 0; i < kpis.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = cur.x + col * (cardW + gap);
    const y = cur.y + row * (cardH + gap);
    cur.items.push({
      kind: "rect",
      x: x,
      y: y,
      w: cardW,
      h: cardH,
      fill: PAPER_THEME.card,
      stroke: PAPER_THEME.rule,
      radius: 3,
    });
    cur.items.push({
      kind: "text",
      x: x + 6,
      y: y + 7,
      w: cardW - 12,
      text: displayLabel(kpis[i].label, kpis[i].path),
      size: 7,
      color: PAPER_THEME.muted,
    });
    const raw = ok ? getPath(data, kpis[i].path) : undefined;
    const missingMoney = ok && kpis[i].format === "money" && (raw == null || raw === "");
    const value = !ok ? "—" : missingMoney ? "Unavailable" : formatValue(raw, kpis[i].format, { path: kpis[i].path, label: kpis[i].label });
    cur.items.push({
      kind: "text",
      x: x + 6,
      y: y + (cur.compact ? 16 : 20),
      w: cardW - 12,
      text: error && !ok ? "n/a" : value,
      size: cur.compact ? 11 : 12,
      bold: true,
      color: PAPER_THEME.ink,
    });
  }
  cur.y += rows * (cardH + gap) + (cur.compact ? 6 : 8);
  if (ok && data && typeof data === "object" && (data as { financialsIncomplete?: boolean }).financialsIncomplete) {
    ensureRoom(cur, 14);
    cur.items.push({
      kind: "text",
      x: cur.x,
      y: cur.y,
      w: cur.width,
      text: "AR, AP, or inventory did not load. Those figures are Unavailable, not zero.",
      size: 8,
      color: PAPER_THEME.accent,
    });
    cur.y += 12;
  }
}

function columnWidths(cols: TableColumnBind[], total: number) {
  const weights = cols.map(function (col) {
    const id = (col.key + " " + col.label + " " + (col.format || "")).toLowerCase();
    if (col.format === "money" || /amount|amt|balance|\$|overdue/.test(id)) return 1.45;
    if (/detail|why|desc|note/.test(id)) return 2.8;
    if (/title|name|exception|customer/.test(id)) return 1.8;
    if (/invoice|#|cust/.test(id)) return 1.35;
    return 1;
  });
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i];
  if (!sum) sum = cols.length || 1;
  return weights.map(function (weight) {
    return (weight / sum) * total;
  });
}

function paintLines(
  cur: Cursor,
  lines: string[],
  x: number,
  y: number,
  w: number,
  size: number,
  color: string,
  bold?: boolean
) {
  const step = size + 3;
  for (let i = 0; i < lines.length; i++) {
    cur.items.push({
      kind: "text",
      x: x,
      y: y + i * step,
      w: w,
      text: lines[i],
      size: size,
      bold: bold,
      color: color,
    });
  }
  return Math.max(1, lines.length) * step;
}

function layoutTable(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  const spec = block.bind && block.bind.table;
  if (!spec) return;
  titleBlock(cur, block.title);
  const { data, ok, error } = resolvedData(block, resolved);
  const rows = ok ? asRows(getPath(data, spec.rowsPath)).slice(0, spec.limit || 12) : [];
  const cols = spec.columns;
  if (!ok) {
    ensureRoom(cur, 16);
    cur.items.push({
      kind: "text",
      x: cur.x,
      y: cur.y,
      w: cur.width,
      text: error || "No data",
      size: 9,
      color: PAPER_THEME.muted,
    });
    cur.y += 16;
    return;
  }
  if (!rows.length) {
    ensureRoom(cur, 16);
    cur.items.push({
      kind: "text",
      x: cur.x,
      y: cur.y,
      w: cur.width,
      text: "No rows for this window.",
      size: 9,
      color: PAPER_THEME.muted,
    });
    cur.y += 16;
    return;
  }
  const widths = columnWidths(cols, cur.width);
  const bodySize = cur.compact ? 7 : 8;
  const rowLine = cur.compact ? 10 : 11;
  const headerLines: string[][] = [];
  let headerH = cur.compact ? 14 : 16;
  for (let c = 0; c < cols.length; c++) {
    const lines = wrap(displayLabel(cols[c].label, cols[c].key), charsFor(Math.max(24, widths[c] - 8), 7));
    headerLines.push(lines);
    headerH = Math.max(headerH, 8 + lines.length * 10);
  }
  function drawHeader(y: number) {
    cur.items.push({ kind: "rect", x: cur.x, y: y, w: cur.width, h: headerH, fill: "#efe4cc" });
    let x = cur.x;
    for (let c = 0; c < cols.length; c++) {
      paintLines(cur, headerLines[c], x + 4, y + 4, widths[c] - 8, 7, PAPER_THEME.muted, true);
      x += widths[c];
    }
  }
  const paintedRows: { lines: string[][]; height: number }[] = [];
  for (let r = 0; r < rows.length; r++) {
    const cellLines: string[][] = [];
    let rowH = cur.compact ? 12 : 14;
    for (let c = 0; c < cols.length; c++) {
      const col: TableColumnBind = cols[c];
      const lines = wrap(
        formatValue(rows[r][col.key], col.format, { key: col.key, label: col.label }),
        charsFor(Math.max(24, widths[c] - 8), bodySize)
      );
      cellLines.push(lines);
      rowH = Math.max(rowH, 6 + lines.length * rowLine);
    }
    paintedRows.push({ lines: cellLines, height: rowH });
  }
  if (cur.compact) {
    const rowsThatFit = function () {
      const room = cur.bottom - cur.y;
      let used = headerH;
      let keep = 0;
      for (; keep < paintedRows.length; keep++) {
        if (used + paintedRows[keep].height > room) break;
        used += paintedRows[keep].height;
      }
      return keep;
    };
    let keep = rowsThatFit();
    if (keep === 0 && paintedRows.length) {
      ensureRoom(cur, headerH + paintedRows[0].height);
      keep = rowsThatFit();
    }
    if (keep > 0 && keep < paintedRows.length) paintedRows.length = keep;
  }
  ensureRoom(cur, headerH + 16);
  drawHeader(cur.y);
  cur.y += headerH;
  for (let r = 0; r < paintedRows.length; r++) {
    const cellLines = paintedRows[r].lines;
    const rowH = paintedRows[r].height;
    if (!cur.compact) {
      ensureRoom(cur, rowH);
      if (cur.y === cur.margins.top + cur.headerH + 8 && r > 0) {
        drawHeader(cur.y);
        cur.y += headerH;
      }
    }
    if (r % 2 === 1) {
      cur.items.push({ kind: "rect", x: cur.x, y: cur.y, w: cur.width, h: rowH, fill: "#fbf6ec" });
    }
    let x = cur.x;
    for (let c = 0; c < cols.length; c++) {
      paintLines(cur, cellLines[c], x + 4, cur.y + 3, widths[c] - 8, bodySize, PAPER_THEME.ink);
      x += widths[c];
    }
    cur.y += rowH;
  }
  cur.items.push({
    kind: "line",
    x1: cur.x,
    y1: cur.y,
    x2: cur.x + cur.width,
    y2: cur.y,
    color: PAPER_THEME.rule,
  });
  cur.y += cur.compact ? 6 : 10;
}

function layoutChart(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  const spec = block.bind && block.bind.chart;
  if (!spec) return;
  titleBlock(cur, block.title);
  const chartH = 120;
  ensureRoom(cur, chartH + 8);
  const { data, ok, error } = resolvedData(block, resolved);
  cur.items.push({
    kind: "rect",
    x: cur.x,
    y: cur.y,
    w: cur.width,
    h: chartH,
    fill: PAPER_THEME.card,
    stroke: PAPER_THEME.rule,
    radius: 3,
  });
  const rows = ok ? asRows(getPath(data, spec.rowsPath)).slice(0, spec.limit || 8) : [];
  if (!ok || !rows.length) {
    cur.items.push({
      kind: "text",
      x: cur.x + 8,
      y: cur.y + 20,
      w: cur.width - 16,
      text: error || "No chart series from this dashboard API.",
      size: 9,
      color: PAPER_THEME.muted,
    });
    cur.y += chartH + 10;
    return;
  }
  let max = 0;
  const values: { label: string; value: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const value = Number(rows[i][spec.yKey]) || 0;
    if (value > max) max = value;
    values.push({ label: String(rows[i][spec.xKey] == null ? "" : rows[i][spec.xKey]), value: value });
  }
  if (max <= 0) max = 1;
  const plotX = cur.x + 10;
  const plotY = cur.y + 10;
  const plotW = cur.width - 20;
  const plotH = chartH - 32;
  const barW = Math.max(8, plotW / values.length - 6);
  for (let i = 0; i < values.length; i++) {
    const h = (values[i].value / max) * plotH;
    const x = plotX + i * (plotW / values.length) + 3;
    const y = plotY + plotH - h;
    cur.items.push({
      kind: "rect",
      x: x,
      y: y,
      w: barW,
      h: Math.max(2, h),
      fill: PAPER_THEME.accent,
    });
    cur.items.push({
      kind: "text",
      x: x - 2,
      y: plotY + plotH + 3,
      w: barW + 8,
      text: values[i].label.slice(0, 10),
      size: 6,
      color: PAPER_THEME.muted,
    });
  }
  cur.y += chartH + 10;
}

function layoutNarrative(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  titleBlock(cur, block.title);
  const { data, ok, error } = resolvedData(block, resolved);
  const path = (block.bind && block.bind.narrativePath) || "";
  const text = ok ? String(getPath(data, path) || (block.bind && block.bind.text) || "") : error || "";
  const sections = narrativeBlocks(text);
  const contentW = cur.width - 16;
  const bodySize = cur.compact ? 9 : 10;
  const lineStep = cur.compact ? 11 : 13;
  const sectionStep = cur.compact ? 12 : 14;
  let h = cur.compact ? 10 : 12;
  const painted: { title: string; lines: string[][] }[] = [];
  for (let s = 0; s < sections.length; s++) {
    const body: string[][] = [];
    if (sections[s].title) h += sectionStep;
    for (let i = 0; i < sections[s].lines.length; i++) {
      const lines = wrap(sections[s].lines[i], charsFor(contentW, bodySize));
      body.push(lines);
      h += lines.length * lineStep + 2;
    }
    h += cur.compact ? 4 : 6;
    painted.push({ title: sections[s].title, lines: body });
  }
  ensureRoom(cur, h);
  cur.items.push({
    kind: "rect",
    x: cur.x,
    y: cur.y,
    w: cur.width,
    h: h,
    fill: PAPER_THEME.card,
    stroke: PAPER_THEME.accent,
    radius: 3,
  });
  let y = cur.y + (cur.compact ? 6 : 8);
  for (let s = 0; s < painted.length; s++) {
    if (painted[s].title) {
      cur.items.push({
        kind: "text",
        x: cur.x + 8,
        y: y,
        w: contentW,
        text: painted[s].title,
        size: 8,
        bold: true,
        color: PAPER_THEME.accent,
      });
      y += sectionStep;
    }
    for (let i = 0; i < painted[s].lines.length; i++) {
      const lines = painted[s].lines[i];
      for (let n = 0; n < lines.length; n++) {
        cur.items.push({
          kind: "text",
          x: cur.x + 8,
          y: y,
          w: contentW,
          text: lines[n],
          size: bodySize,
          color: PAPER_THEME.ink,
        });
        y += lineStep;
      }
      y += 2;
    }
    y += cur.compact ? 2 : 4;
  }
  cur.y += h + (cur.compact ? 6 : 10);
}

function metricEntries(metrics: unknown): { label: string; value: string }[] {
  if (!metrics || typeof metrics !== "object") return [];
  const obj = metrics as Record<string, any>;
  const keys = Object.keys(obj);
  const out: { label: string; value: string }[] = [];
  for (let i = 0; i < keys.length && out.length < 6; i++) {
    const row = obj[keys[i]];
    if (!row || typeof row !== "object") continue;
    const label = scoreMetricLabel(keys[i], row);
    const value = formatScorecardMetric(keys[i], row.current, row.yoyPct);
    out.push({ label: label, value: value });
  }
  return out;
}

function layoutScorecard(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  const spec = block.bind && block.bind.scorecard;
  if (!spec) return;
  titleBlock(cur, block.title);
  const { data, ok, error } = resolvedData(block, resolved);
  const boxH = cur.compact ? 56 : 72;
  const gradeBox = cur.compact ? 40 : 52;
  ensureRoom(cur, boxH + 6);
  cur.items.push({
    kind: "rect",
    x: cur.x,
    y: cur.y,
    w: cur.width,
    h: boxH,
    fill: PAPER_THEME.card,
    stroke: PAPER_THEME.gold,
    radius: 3,
  });
  const grade = ok ? String(getPath(data, spec.gradePath) || "—") : "—";
  const score = ok && spec.scorePath ? getPath(data, spec.scorePath) : null;
  const label = ok && spec.labelPath ? String(getPath(data, spec.labelPath) || "") : "";
  cur.items.push({
    kind: "rect",
    x: cur.x + 10,
    y: cur.y + (cur.compact ? 8 : 10),
    w: gradeBox,
    h: gradeBox,
    fill: PAPER_THEME.accent,
    radius: 4,
  });
  cur.items.push({
    kind: "text",
    x: cur.x + 10,
    y: cur.y + (cur.compact ? 18 : 24),
    w: gradeBox,
    text: grade,
    size: cur.compact ? 18 : 22,
    bold: true,
    color: "#ffffff",
    align: "center",
  });
  cur.items.push({
    kind: "text",
    x: cur.x + (cur.compact ? 62 : 74),
    y: cur.y + (cur.compact ? 12 : 16),
    w: cur.width - (cur.compact ? 78 : 90),
    text: formatScoreCompareCaption(score, label),
    size: cur.compact ? 10 : 11,
    bold: true,
    color: PAPER_THEME.ink,
  });
  const metrics = ok && spec.metricsPath ? metricEntries(getPath(data, spec.metricsPath)) : [];
  const line = metrics
    .slice(0, 4)
    .map(function (m) {
      return m.label + " " + m.value;
    })
    .join("   ·   ");
  cur.items.push({
    kind: "text",
    x: cur.x + (cur.compact ? 62 : 74),
    y: cur.y + (cur.compact ? 30 : 36),
    w: cur.width - (cur.compact ? 78 : 90),
    text: !ok ? error || "Scorecard unavailable" : line || "Grounded in the Sales Scorecard API.",
    size: 8,
    color: PAPER_THEME.muted,
  });
  cur.y += boxH + (cur.compact ? 8 : 10);
}

function layoutText(cur: Cursor, block: ReportBlock) {
  const text = (block.bind && block.bind.text) || block.title || "";
  if (!text) return;
  const lines = wrap(text, charsFor(cur.width, 9));
  ensureRoom(cur, lines.length * 12 + 6);
  for (let i = 0; i < lines.length; i++) {
    cur.items.push({
      kind: "text",
      x: cur.x,
      y: cur.y,
      w: cur.width,
      text: lines[i],
      size: 9,
      color: PAPER_THEME.muted,
    });
    cur.y += 12;
  }
  cur.y += 6;
}

function layoutDivider(cur: Cursor) {
  ensureRoom(cur, 14);
  cur.items.push({
    kind: "line",
    x1: cur.x,
    y1: cur.y + 4,
    x2: cur.x + cur.width,
    y2: cur.y + 4,
    color: PAPER_THEME.rule,
  });
  cur.y += 14;
}

function layoutSpacer(cur: Cursor, block: ReportBlock) {
  const h = (block.bind && block.bind.height) || 16;
  ensureRoom(cur, h);
  cur.y += h;
}

function layoutImage(cur: Cursor, block: ReportBlock) {
  const h = (block.bind && block.bind.height) || 48;
  ensureRoom(cur, h + 8);
  if (block.bind && block.bind.src) {
    cur.items.push({
      kind: "image",
      x: cur.x,
      y: cur.y,
      w: Math.min(cur.width, h),
      h: h,
      src: block.bind.src,
    });
  } else {
    drawSeal(cur.items, cur.x, cur.y, h);
  }
  cur.y += h + 8;
}

function layoutBlock(cur: Cursor, block: ReportBlock, resolved: ResolvedMap) {
  if (block.type === "kpi") return layoutKpi(cur, block, resolved);
  if (block.type === "table") return layoutTable(cur, block, resolved);
  if (block.type === "chart") return layoutChart(cur, block, resolved);
  if (block.type === "narrative") return layoutNarrative(cur, block, resolved);
  if (block.type === "scorecard") return layoutScorecard(cur, block, resolved);
  if (block.type === "text") return layoutText(cur, block);
  if (block.type === "divider") return layoutDivider(cur);
  if (block.type === "spacer") return layoutSpacer(cur, block);
  if (block.type === "image") return layoutImage(cur, block);
}

export function layoutReport(doc: ReportDoc, resolved: ResolvedMap, filters: ReportFilters): LaidOutPage[] {
  const box = pageBoxFromDoc(doc);
  const margins = normalizeMargins(doc.margins);
  const cur: Cursor = {
    x: margins.left,
    y: margins.top,
    width: box.width - margins.left - margins.right,
    bottom: box.height - margins.bottom - 22,
    pageWidth: box.width,
    pageHeight: box.height,
    items: [],
    pages: [],
    headerH: 36,
    footerH: 22,
    margins: margins,
    doc: doc,
    filters: filters,
    compact: isExecutiveOnePager(doc),
  };

  const pages = doc.pages.length ? doc.pages : [{ id: "p", blocks: [] }];
  for (let p = 0; p < pages.length; p++) {
    if (p > 0) {
      drawChrome(cur, false);
      pushPage(cur);
    }
    cur.y = margins.top;
    drawChrome(cur, true);
    cur.y = margins.top + cur.headerH + 8;
    const blocks = pages[p].blocks;
    if (!blocks.length) {
      cur.items.push({
        kind: "text",
        x: cur.x,
        y: cur.y,
        w: cur.width,
        text: "Empty page — ask Mike to add a section, or drop a template block.",
        size: 10,
        color: PAPER_THEME.muted,
      });
    }
    for (let i = 0; i < blocks.length; i++) {
      layoutBlock(cur, blocks[i], resolved);
    }
  }
  drawChrome(cur, false);
  pushPage(cur);

  const pageCount = cur.pages.length;
  for (let i = 0; i < cur.pages.length; i++) {
    const page = cur.pages[i];
    page.pageCount = pageCount;
    if (doc.footer.showPageNumbers) {
      for (let j = 0; j < page.items.length; j++) {
        const item = page.items[j];
        if (item.kind === "text" && item.align === "right" && item.text === "") {
          item.text = "Page " + page.pageNumber + " of " + pageCount;
        }
      }
    }
  }
  return cur.pages;
}
