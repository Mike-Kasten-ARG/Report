import {
  CASH_FLOW_COMP_COLUMNS,
  cashFlowCompValue,
  type CashFlowCompLine,
  type CashFlowStatement,
} from "./glCashFlow";
import { formatDate } from "./format/display";
import { fmtAcct, fmtPct } from "./glFormat";
import {
  STATEMENT_MONEY_COLUMNS,
  statementColumnsFor,
  statementColumnValue,
  type BuiltStatement,
  type StatementLineRow,
  type StatementMoneyColumn,
} from "./glStatement";
import { statementPackageFilename, statementPackageScopeLabel } from "./glStatementPackage";
import type { PackageBudgetComparison, PackageBudgetMoneyRow } from "./glStatementPackageBudget";
import { packageBudgetCoverValue } from "./glStatementPackageBudget";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 40;
/** Sized for two meta lines. Extra wrap lines grow this so the header rule stays above the body. */
const BASE_HEADER_H = 78;
const META_LINE_H = 10;
const FOOTER_H = 28;
const COL = {
  label: MARGIN,
  current: 348,
  ytd: 424,
  prior: 500,
  variance: PAGE_W - MARGIN,
};
const MONEY_COL_W = 52;

function moneyColWidth(count: number) {
  return count <= 4 ? 88 : MONEY_COL_W;
}

function moneyColX(index: number, count = STATEMENT_MONEY_COLUMNS.length) {
  return PAGE_W - MARGIN - (count - 1 - index) * moneyColWidth(count);
}

function formatStatementCell(key: StatementMoneyColumn["key"], format: "money" | "pct", moneyRow: StatementLineRow["money"]) {
  const value = statementColumnValue(moneyRow, key);
  if (format === "pct") return value == null ? "-" : fmtPct(value);
  return value == null ? "-" : fmtAcct(value);
}

export type StatementPdfContext = {
  tenantName?: string | null;
  companyTag?: string | null;
  generatedAt?: string | null;
};

type TextAlign = "left" | "right" | "center";

type DrawOp =
  | { t: "text"; x: number; y: number; text: string; size: number; bold?: boolean; gray?: number; align?: TextAlign }
  | { t: "rule"; x: number; y: number; w: number; lw?: number; gray?: number };

type Page = { ops: DrawOp[] };

type Flow = {
  pages: Page[];
  y: number;
  headerH: number;
};

function toWinAnsi(value: string) {
  return String(value == null ? "" : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u00B7/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function pdfEscape(value: string) {
  return toWinAnsi(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function textWidth(value: string, size: number, bold?: boolean) {
  return toWinAnsi(value).length * size * (bold ? 0.55 : 0.5);
}

function clipToWidth(text: string, size: number, maxW: number, bold?: boolean) {
  const raw = toWinAnsi(String(text || ""));
  if (textWidth(raw, size, bold) <= maxW) return raw;
  let out = raw;
  while (out.length > 1 && textWidth(out + "...", size, bold) > maxW) {
    out = out.slice(0, -1);
  }
  return out + "...";
}

function wrapToWidth(text: string, size: number, maxW: number, bold?: boolean) {
  const raw = toWinAnsi(String(text || "")).replace(/\s+/g, " ").trim();
  if (!raw) return [""];
  const words = raw.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (textWidth(next, size, bold) > maxW && cur) {
      lines.push(cur);
      cur = words[i];
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function money(n: number) {
  return fmtAcct(n);
}

function preparedLabel(value?: string | null) {
  const raw = String(value || "").trim();
  if (!raw) return formatDate(new Date().toISOString().slice(0, 10));
  return formatDate(raw.slice(0, 10), raw);
}

function scopeLine(ctx?: StatementPdfContext) {
  return statementPackageScopeLabel({
    tenantName: ctx && ctx.tenantName,
    companyTag: ctx && ctx.companyTag,
  });
}

function contentTop(headerH: number) {
  return PAGE_H - MARGIN - headerH;
}

function contentBottom() {
  return MARGIN + FOOTER_H;
}

function newFlow(headerH: number): Flow {
  return { pages: [], y: contentTop(headerH), headerH: headerH };
}

function startPage(flow: Flow) {
  flow.pages.push({ ops: [] });
  flow.y = contentTop(flow.headerH);
}

function currentPage(flow: Flow) {
  if (!flow.pages.length) startPage(flow);
  return flow.pages[flow.pages.length - 1];
}

function ensureSpace(flow: Flow, height: number, onNewPage?: (next: Flow) => void) {
  if (!flow.pages.length) startPage(flow);
  if (flow.y - height >= contentBottom()) return;
  startPage(flow);
  if (onNewPage) onNewPage(flow);
}

function addOp(flow: Flow, op: DrawOp) {
  currentPage(flow).ops.push(op);
}

function addText(
  flow: Flow,
  text: string,
  opts: { x: number; size: number; bold?: boolean; gray?: number; align?: TextAlign; gap?: number }
) {
  const size = opts.size;
  const gap = opts.gap != null ? opts.gap : size + 4;
  ensureSpace(flow, gap);
  flow.y -= gap;
  addOp(flow, {
    t: "text",
    x: opts.x,
    y: flow.y,
    text: text,
    size: size,
    bold: opts.bold,
    gray: opts.gray,
    align: opts.align,
  });
}

function addRule(flow: Flow, gray = 0.55, gap = 8) {
  ensureSpace(flow, gap + 1);
  flow.y -= gap;
  addOp(flow, { t: "rule", x: MARGIN, y: flow.y, w: PAGE_W - MARGIN * 2, lw: 0.6, gray: gray });
}

function writeWrapped(flow: Flow, text: string, size: number, opts?: { bold?: boolean; gray?: number; gap?: number }) {
  const lines = wrapToWidth(text, size, PAGE_W - MARGIN * 2, opts && opts.bold);
  for (let i = 0; i < lines.length; i++) {
    addText(flow, lines[i], {
      x: MARGIN,
      size: size,
      bold: opts && opts.bold,
      gray: opts && opts.gray,
      gap: opts && opts.gap != null ? opts.gap : size + 3,
    });
  }
}

function drawColumnHeads(flow: Flow, columns: StatementMoneyColumn[]) {
  ensureSpace(flow, 16);
  flow.y -= 14;
  addOp(flow, {
    t: "text",
    x: COL.label,
    y: flow.y,
    text: "LINE",
    size: 7,
    bold: true,
    gray: 0.35,
    align: "left",
  });
  for (let i = 0; i < columns.length; i++) {
    addOp(flow, {
      t: "text",
      x: moneyColX(i, columns.length),
      y: flow.y,
      text: columns[i].pdfLabel,
      size: 7,
      bold: true,
      gray: 0.35,
      align: "right",
    });
  }
  addOp(flow, { t: "rule", x: MARGIN, y: flow.y - 3, w: PAGE_W - MARGIN * 2, lw: 0.5, gray: 0.7 });
  flow.y -= 6;
}

function writeStatementRow(flow: Flow, row: StatementLineRow, columns: StatementMoneyColumn[], onNewPage: (next: Flow) => void) {
  if (row.kind === "spacer") return;
  const indent = row.indent ? row.indent * 10 : 0;
  const labelX = COL.label + indent;
  const labelW = moneyColX(0, columns.length) - labelX - 8;
  const isHead = row.kind === "header";
  const bold = row.kind === "total" || row.kind === "subtotal" || isHead;
  const size = row.kind === "total" ? 9 : 8;
  const gap = row.kind === "total" ? 13 : 11;
  ensureSpace(flow, gap + 2, onNewPage);
  flow.y -= gap;
  addOp(flow, {
    t: "text",
    x: labelX,
    y: flow.y,
    text: clipToWidth(isHead ? row.label.toUpperCase() : row.label, size, labelW, bold),
    size: size,
    bold: bold,
    gray: isHead ? 0.35 : 0,
  });
  if (isHead) return;
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    addOp(flow, {
      t: "text",
      x: moneyColX(i, columns.length),
      y: flow.y,
      text: formatStatementCell(col.key, col.format, row.money),
      size: size > 8 ? 7.5 : 7,
      bold: bold,
      align: "right",
    });
  }
  if (row.kind === "total" || row.kind === "subtotal") {
    addOp(flow, { t: "rule", x: MARGIN, y: flow.y + size + 1, w: PAGE_W - MARGIN * 2, lw: 0.4, gray: 0.75 });
  }
}

function writeBuiltStatement(flow: Flow, built: BuiltStatement) {
  const columns = statementColumnsFor(built);
  const onNewPage = function () {
    drawColumnHeads(flow, columns);
  };
  drawColumnHeads(flow, columns);
  for (let i = 0; i < built.lines.length; i++) {
    writeStatementRow(flow, built.lines[i], columns, onNewPage);
  }
  addRule(flow, 0.7, 12);
  writeWrapped(flow, built.recon.note, 8, { gray: 0.25, gap: 11 });
  if (built.unmappedGroups && built.unmappedGroups.length) {
    writeWrapped(flow, "Unmapped groups: " + built.unmappedGroups.join(", "), 8, { gray: 0.3, gap: 11 });
  }
}

function cashFlowCompColX(index: number) {
  return PAGE_W - MARGIN - (CASH_FLOW_COMP_COLUMNS.length - 1 - index) * 58;
}

function formatCashFlowCompCell(line: CashFlowCompLine, key: (typeof CASH_FLOW_COMP_COLUMNS)[number]["id"]) {
  const value = cashFlowCompValue(line.money, key);
  return value == null ? "-" : money(value);
}

function drawCashFlowCompHeads(flow: Flow) {
  ensureSpace(flow, 16);
  flow.y -= 14;
  addOp(flow, {
    t: "text",
    x: COL.label,
    y: flow.y,
    text: "LINE",
    size: 7,
    bold: true,
    gray: 0.35,
    align: "left",
  });
  for (let i = 0; i < CASH_FLOW_COMP_COLUMNS.length; i++) {
    addOp(flow, {
      t: "text",
      x: cashFlowCompColX(i),
      y: flow.y,
      text: CASH_FLOW_COMP_COLUMNS[i].pdfLabel,
      size: 7,
      bold: true,
      gray: 0.35,
      align: "right",
    });
  }
  addOp(flow, { t: "rule", x: MARGIN, y: flow.y - 3, w: PAGE_W - MARGIN * 2, lw: 0.5, gray: 0.7 });
  flow.y -= 6;
}

function writeCashFlowCompRow(flow: Flow, row: CashFlowCompLine, onNewPage: (next: Flow) => void) {
  const indent = row.indent ? row.indent * 10 : 0;
  const labelX = COL.label + indent;
  const labelW = cashFlowCompColX(0) - labelX - 8;
  const isHead = row.kind === "header";
  const bold = row.kind === "total" || row.kind === "subtotal" || isHead;
  const size = row.kind === "total" ? 9 : 8;
  const gap = row.kind === "total" ? 13 : 11;
  ensureSpace(flow, gap + 2, onNewPage);
  flow.y -= gap;
  addOp(flow, {
    t: "text",
    x: labelX,
    y: flow.y,
    text: clipToWidth(isHead ? row.label.toUpperCase() : row.label, size, labelW, bold),
    size: size,
    bold: bold,
    gray: isHead ? 0.35 : 0,
  });
  if (isHead) return;
  for (let i = 0; i < CASH_FLOW_COMP_COLUMNS.length; i++) {
    addOp(flow, {
      t: "text",
      x: cashFlowCompColX(i),
      y: flow.y,
      text: formatCashFlowCompCell(row, CASH_FLOW_COMP_COLUMNS[i].id),
      size: size > 8 ? 7.5 : 7,
      bold: bold,
      align: "right",
    });
  }
  if (row.kind === "total" || row.kind === "subtotal") {
    addOp(flow, { t: "rule", x: MARGIN, y: flow.y + size + 1, w: PAGE_W - MARGIN * 2, lw: 0.4, gray: 0.75 });
  }
}

function writeCashFlow(flow: Flow, cf: CashFlowStatement) {
  if (cf.story) writeWrapped(flow, cf.story, 9, { gap: 12 });
  const comps = cf.comparisons;
  if (comps && comps.legend) writeWrapped(flow, comps.legend, 8, { gray: 0.3, gap: 11 });
  addRule(flow, 0.65, 10);
  if (comps && comps.lines && comps.lines.length) {
    const onNewPage = function () {
      drawCashFlowCompHeads(flow);
    };
    drawCashFlowCompHeads(flow);
    for (let i = 0; i < comps.lines.length; i++) {
      writeCashFlowCompRow(flow, comps.lines[i], onNewPage);
    }
  } else {
    addText(flow, "Cash flow comparisons are not available for this period.", {
      x: MARGIN,
      size: 9,
      gray: 0.35,
      gap: 14,
    });
  }
  addRule(flow, 0.7, 14);
  writeWrapped(
    flow,
    cf.recon && cf.recon.note
      ? cf.recon.label + ". " + cf.recon.note
      : cf.ties
        ? "RECONCILED. Beginning cash + period activity equals ending cash."
        : "REVIEW REQUIRED. Cash flow is off by " + money(cf.tieDiff) + " versus beginning + period activity.",
    8,
    { gray: 0.25, gap: 11 }
  );
  if (cf.nonCash && cf.nonCash.length) {
    writeWrapped(
      flow,
      "Non-cash: " +
        cf.nonCash
          .map(function (row) {
            return row.label + " " + money(row.amount);
          })
          .join("; ") +
        ".",
      8,
      { gray: 0.3, gap: 11 }
    );
  }
  if (cf.trust && cf.trust.residualNote) {
    writeWrapped(flow, cf.trust.residualNote, 8, { gray: 0.3, gap: 11 });
  }
  if (cf.trust && cf.trust.unmappedAccounts && cf.trust.unmappedAccounts.length) {
    writeWrapped(
      flow,
      "Unmapped GL accounts with activity: " +
        cf.trust.unmappedAccounts
          .map(function (row) {
            const id = row.glNum ? row.glNum : row.groupCode;
            return id + " " + money(row.amount);
          })
          .join("; ") +
        ". Add each account or its group to the O/I/F map.",
      8,
      { gray: 0.3, gap: 11 }
    );
  }
  if (cf.prior) {
    writeWrapped(
      flow,
      "Prior year through the same month: operations " +
        money(cf.prior.operating) +
        ", investing " +
        money(cf.prior.investing) +
        ", financing " +
        money(cf.prior.financing) +
        ", net change " +
        money(cf.prior.netChange) +
        ".",
      8,
      { gray: 0.3, gap: 11 }
    );
  }
  if (comps && comps.missingNote) {
    writeWrapped(flow, comps.missingNote, 8, { gray: 0.3, gap: 11 });
  }
}

function writeCover(flow: Flow, input: {
  pl: BuiltStatement;
  bs: BuiltStatement;
  cashFlow: CashFlowStatement;
  ctx?: StatementPdfContext;
  budget?: PackageBudgetComparison | null;
}) {
  startPage(flow);
  addText(flow, "ASK MIKE BI", { x: MARGIN, size: 10, bold: true, gray: 0.35, gap: 14 });
  addText(flow, "Financial statements", { x: MARGIN, size: 22, bold: true, gap: 26 });
  addText(flow, scopeLine(input.ctx), { x: MARGIN, size: 13, bold: true, gap: 18 });
  addRule(flow, 0.45, 10);
  const period = input.pl.asOf.label;
  const budgetLine = input.budget ? packageBudgetCoverValue(input.budget) : "Not included";
  const rows = [
    ["Period", period + (input.cashFlow.asOfLabel ? "  ·  cash through " + input.cashFlow.asOfLabel : "")],
    [
      "Layouts",
      input.pl.layoutName +
        (input.pl.savedLayout ? " (saved)" : "") +
        "  ·  " +
        input.bs.layoutName +
        (input.bs.savedLayout ? " (saved)" : ""),
    ],
    ["Budget", clipToWidth(budgetLine, 10, PAGE_W - MARGIN - 80)],
    ["Prepared", preparedLabel(input.ctx && input.ctx.generatedAt)],
    ["Contents", "Profit & Loss, Balance Sheet, Cash Flow (Mo/Q/YTD/PY), Budget comparison"],
  ];
  for (let i = 0; i < rows.length; i++) {
    ensureSpace(flow, 16);
    flow.y -= 16;
    addOp(flow, { t: "text", x: MARGIN, y: flow.y, text: rows[i][0].toUpperCase(), size: 8, bold: true, gray: 0.4 });
    addOp(flow, { t: "text", x: MARGIN + 70, y: flow.y, text: rows[i][1], size: 10 });
  }
  addRule(flow, 0.7, 16);
  writeWrapped(
    flow,
    "This package uses the same period, tenant scope, and statement layouts as the GL Dash statement pages. Cash Flow shows month, quarter, YTD, and prior-year comparisons. Budget vs actual uses stored GL budget versions for the fiscal year. Missing budgets and missing cash-flow windows are left blank — they are not invented. Each statement starts on a new page.",
    9,
    { gray: 0.25, gap: 13 }
  );
}

const BUDGET_COL = {
  account: MARGIN,
  desc: 108,
  actual: 348,
  budget: 424,
  variance: 500,
  pct: PAGE_W - MARGIN,
};

function drawBudgetHeads(flow: Flow) {
  ensureSpace(flow, 16);
  flow.y -= 14;
  const heads = [
    { text: "Account", x: BUDGET_COL.account, align: "left" as TextAlign },
    { text: "Description", x: BUDGET_COL.desc, align: "left" as TextAlign },
    { text: "Actual", x: BUDGET_COL.actual, align: "right" as TextAlign },
    { text: "Budget", x: BUDGET_COL.budget, align: "right" as TextAlign },
    { text: "Variance", x: BUDGET_COL.variance, align: "right" as TextAlign },
    { text: "Var %", x: BUDGET_COL.pct, align: "right" as TextAlign },
  ];
  for (let i = 0; i < heads.length; i++) {
    addOp(flow, {
      t: "text",
      x: heads[i].x,
      y: flow.y,
      text: heads[i].text.toUpperCase(),
      size: 7.5,
      bold: true,
      gray: 0.35,
      align: heads[i].align,
    });
  }
  addOp(flow, { t: "rule", x: MARGIN, y: flow.y - 3, w: PAGE_W - MARGIN * 2, lw: 0.5, gray: 0.7 });
  flow.y -= 6;
}

function writeBudgetMoneyRow(
  flow: Flow,
  row: PackageBudgetMoneyRow,
  onNewPage: () => void,
  opts?: { bold?: boolean; label?: string }
) {
  const gap = opts && opts.bold ? 13 : 11;
  ensureSpace(flow, gap + 2, onNewPage);
  flow.y -= gap;
  const label = opts && opts.label ? opts.label : row.glNum || row.groupCode || "";
  addOp(flow, {
    t: "text",
    x: BUDGET_COL.account,
    y: flow.y,
    text: clipToWidth(label, 8, 62, opts && opts.bold),
    size: 8,
    bold: opts && opts.bold,
  });
  addOp(flow, {
    t: "text",
    x: BUDGET_COL.desc,
    y: flow.y,
    text: clipToWidth(row.glDesc || row.groupCode || row.periodLabel || "", 8, 220),
    size: 8,
    bold: opts && opts.bold,
  });
  const cells = [
    { text: money(row.actual), x: BUDGET_COL.actual },
    { text: money(row.budget), x: BUDGET_COL.budget },
    { text: money(row.variance), x: BUDGET_COL.variance },
    { text: row.variancePct == null ? "—" : fmtPct(row.variancePct), x: BUDGET_COL.pct },
  ];
  for (let i = 0; i < cells.length; i++) {
    addOp(flow, {
      t: "text",
      x: cells[i].x,
      y: flow.y,
      text: cells[i].text,
      size: 8,
      bold: opts && opts.bold,
      align: "right",
    });
  }
}

function writeBudgetComparison(flow: Flow, cmp: PackageBudgetComparison) {
  if (!cmp.hasBudget) {
    writeWrapped(flow, cmp.emptyReason || "insufficient data", 10, { bold: true, gap: 16 });
    writeWrapped(
      flow,
      "The P&L, Balance Sheet, and Cash Flow in this package are unchanged. Ask Mike will not invent a budget.",
      9,
      { gray: 0.25, gap: 13 }
    );
    return;
  }
  writeWrapped(
    flow,
    cmp.budgetName +
      "  ·  " +
      cmp.budgetStatus +
      "  ·  " +
      cmp.periodLabel +
      (cmp.versions.length > 1 ? "  ·  " + cmp.versions.length + " versions stored" : ""),
    9,
    { bold: true, gap: 14 }
  );
  addText(flow, "Selected period — Actual vs Budget", { x: MARGIN, size: 9, bold: true, gap: 16 });
  const onNewPage = function () {
    drawBudgetHeads(flow);
  };
  drawBudgetHeads(flow);
  if (!cmp.periodRows.length) {
    addText(flow, "insufficient data", {
      x: MARGIN,
      size: 8,
      gray: 0.35,
      gap: 12,
    });
  }
  for (let i = 0; i < cmp.periodRows.length; i++) {
    writeBudgetMoneyRow(flow, cmp.periodRows[i], onNewPage);
  }
  writeBudgetMoneyRow(
    flow,
    {
      glNum: "",
      glDesc: "Total",
      groupCode: "",
      period: cmp.month,
      periodLabel: cmp.periodLabel,
      actual: cmp.periodTotals.actual,
      budget: cmp.periodTotals.budget,
      variance: cmp.periodTotals.variance,
      variancePct: cmp.periodTotals.variancePct,
    },
    onNewPage,
    { bold: true, label: "Total" }
  );
  addRule(flow, 0.7, 14);
  addText(flow, "YTD — Actual vs Budget", { x: MARGIN, size: 9, bold: true, gap: 16 });
  drawBudgetHeads(flow);
  for (let i = 0; i < cmp.ytdRows.length; i++) {
    writeBudgetMoneyRow(flow, cmp.ytdRows[i], onNewPage);
  }
  writeBudgetMoneyRow(
    flow,
    {
      glNum: "",
      glDesc: "YTD total",
      groupCode: "",
      period: null,
      periodLabel: "YTD",
      actual: cmp.ytdTotals.actual,
      budget: cmp.ytdTotals.budget,
      variance: cmp.ytdTotals.variance,
      variancePct: cmp.ytdTotals.variancePct,
    },
    onNewPage,
    { bold: true, label: "YTD" }
  );
  if (cmp.versions.length > 1) {
    addRule(flow, 0.7, 14);
    addText(flow, "Budget versions for this fiscal year", { x: MARGIN, size: 9, bold: true, gap: 16 });
    for (let i = 0; i < cmp.versions.length; i++) {
      const v = cmp.versions[i];
      addText(
        flow,
        (v.selected ? "Used: " : "Stored: ") +
          v.name +
          "  ·  " +
          v.status +
          "  ·  " +
          v.lineCount +
          " lines",
        { x: MARGIN, size: 8, gap: 12 }
      );
    }
  }
}

type Stamp = {
  title: string;
  meta: string;
  ctx?: StatementPdfContext;
};

function stampPages(pages: Page[], stamp: Stamp) {
  const count = pages.length || 1;
  const scope = scopeLine(stamp.ctx);
  const metaLines = wrapToWidth(stamp.meta, 8, PAGE_W - MARGIN * 2);
  for (let i = 0; i < pages.length; i++) {
    const ops = pages[i].ops;
    ops.push({
      t: "text",
      x: MARGIN,
      y: PAGE_H - MARGIN + 4,
      text: "ASK MIKE BI",
      size: 8,
      bold: true,
      gray: 0.4,
    });
    ops.push({
      t: "text",
      x: PAGE_W - MARGIN,
      y: PAGE_H - MARGIN + 4,
      text: scope,
      size: 8,
      align: "right",
      gray: 0.35,
    });
    ops.push({
      t: "text",
      x: MARGIN,
      y: PAGE_H - MARGIN - 16,
      text: stamp.title,
      size: 14,
      bold: true,
    });
    for (let m = 0; m < metaLines.length; m++) {
      ops.push({
        t: "text",
        x: MARGIN,
        y: PAGE_H - MARGIN - 32 - m * META_LINE_H,
        text: metaLines[m],
        size: 8,
        gray: 0.3,
      });
    }
    ops.push({
      t: "rule",
      x: MARGIN,
      y: PAGE_H - MARGIN - statementPdfHeaderRuleOffset(metaLines.length),
      w: PAGE_W - MARGIN * 2,
      lw: 0.8,
      gray: 0.2,
    });
    ops.push({
      t: "rule",
      x: MARGIN,
      y: MARGIN + 16,
      w: PAGE_W - MARGIN * 2,
      lw: 0.4,
      gray: 0.7,
    });
    ops.push({
      t: "text",
      x: MARGIN,
      y: MARGIN + 4,
      text: "Ask Mike BI  ·  tenant-scoped GL statement",
      size: 7.5,
      gray: 0.4,
    });
    ops.push({
      t: "text",
      x: PAGE_W - MARGIN,
      y: MARGIN + 4,
      text: "Page " + (i + 1) + " of " + count,
      size: 7.5,
      align: "right",
      gray: 0.4,
    });
  }
}

function pageStream(page: Page) {
  const ops: string[] = [];
  for (let i = 0; i < page.ops.length; i++) {
    const item = page.ops[i];
    if (item.t === "rule") {
      const g = item.gray == null ? 0.4 : item.gray;
      ops.push(g.toFixed(3) + " g");
      ops.push((item.lw || 0.6).toFixed(2) + " w");
      ops.push(item.x.toFixed(2) + " " + item.y.toFixed(2) + " m");
      ops.push((item.x + item.w).toFixed(2) + " " + item.y.toFixed(2) + " l S");
      ops.push("0 g");
    } else {
      const g = item.gray == null ? 0 : item.gray;
      const size = item.size;
      const text = pdfEscape(item.text);
      let x = item.x;
      if (item.align === "right") x = item.x - textWidth(item.text, size, item.bold);
      if (item.align === "center") x = item.x - textWidth(item.text, size, item.bold) / 2;
      ops.push(g.toFixed(3) + " g");
      ops.push("BT");
      ops.push("/" + (item.bold ? "F2" : "F1") + " " + size.toFixed(1) + " Tf");
      ops.push("1 0 0 1 " + x.toFixed(2) + " " + item.y.toFixed(2) + " Tm");
      ops.push("(" + text + ") Tj");
      ops.push("ET");
      ops.push("0 g");
    }
  }
  return ops.join("\n");
}

function assemblePdf(pages: Page[]): Buffer {
  const safe = pages.length ? pages : [{ ops: [] }];
  const pageCount = safe.length;
  const font1 = 3 + pageCount * 2;
  const font2 = 4 + pageCount * 2;
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const kids: string[] = [];
  for (let i = 0; i < pageCount; i++) kids.push(3 + i * 2 + " 0 R");
  objects.push("<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + pageCount + " >>");
  for (let i = 0; i < pageCount; i++) {
    const content = pageStream(safe[i]);
    const contentId = 4 + i * 2;
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        PAGE_W +
        " " +
        PAGE_H +
        "] /Contents " +
        contentId +
        " 0 R /Resources << /Font << /F1 " +
        font1 +
        " 0 R /F2 " +
        font2 +
        " 0 R >> >> >>"
    );
    objects.push("<< /Length " + Buffer.byteLength(content, "utf8") + " >>\nstream\n" + content + "\nendstream");
  }
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(out, "utf8"));
    out += String(i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xref = Buffer.byteLength(out, "utf8");
  out += "xref\n0 " + (objects.length + 1) + "\n";
  out += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    out += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  out +=
    "trailer\n<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF\n";
  return Buffer.from(out, "utf8");
}

function statementMeta(built: BuiltStatement) {
  const colHint =
    built.kind === "pl" && built.columnLayout === "trailing"
      ? "  ·  Month / YTD / Prior YTD / Last 12 months"
      : "";
  return (
    built.asOf.label +
    "  ·  " +
    built.layoutName +
    (built.savedLayout ? " (saved for this tenant)" : "") +
    colHint +
    "  ·  " +
    built.recon.label
  );
}

function cashFlowMeta(cf: CashFlowStatement, layoutHint?: string) {
  const comps = cf.comparisons && cf.comparisons.legend ? "  ·  " + cf.comparisons.legend : "";
  return (
    "Indirect method  ·  Mo / Q / YTD / PY" +
    comps +
    "  ·  starting cash as of " +
    (cf.beginLabel || "prior year-end") +
    (layoutHint ? "  ·  " + layoutHint : "") +
    "  ·  " +
    (cf.recon && cf.recon.label ? cf.recon.label : cf.ties ? "RECONCILED" : "REVIEW REQUIRED")
  );
}

export function statementPdfHeaderH(metaLineCount: number) {
  return BASE_HEADER_H + Math.max(0, metaLineCount - 2) * META_LINE_H;
}

export function statementPdfHeaderRuleOffset(metaLineCount: number) {
  return 40 + Math.max(0, metaLineCount - 1) * META_LINE_H;
}

/** Header geometry from the same wrap used to stamp the PDF. */
export function statementPdfHeaderLayout(meta: string) {
  const lines = wrapToWidth(String(meta || ""), 8, PAGE_W - MARGIN * 2);
  const n = lines.length;
  const headerH = statementPdfHeaderH(n);
  const ruleOffset = statementPdfHeaderRuleOffset(n);
  return {
    lines: lines,
    headerH: headerH,
    ruleY: PAGE_H - MARGIN - ruleOffset,
    contentTop: contentTop(headerH),
  };
}

function flowForMeta(meta: string): Flow {
  return newFlow(statementPdfHeaderLayout(meta).headerH);
}

export function buildStatementPdf(built: BuiltStatement, ctx?: StatementPdfContext): Buffer {
  const stamp: Stamp = {
    title: built.title.toUpperCase(),
    meta: statementMeta(built),
    ctx: ctx,
  };
  const flow = flowForMeta(stamp.meta);
  startPage(flow);
  writeBuiltStatement(flow, built);
  stampPages(flow.pages, stamp);
  return assemblePdf(flow.pages);
}

export function buildCashFlowStatementPdf(cf: CashFlowStatement, ctx?: StatementPdfContext): Buffer {
  const stamp: Stamp = {
    title: "CASH FLOW STATEMENT",
    meta: cashFlowMeta(cf),
    ctx: ctx,
  };
  const flow = flowForMeta(stamp.meta);
  startPage(flow);
  writeCashFlow(flow, cf);
  stampPages(flow.pages, stamp);
  return assemblePdf(flow.pages);
}

export function buildStatementPackagePdf(input: {
  pl: BuiltStatement;
  bs: BuiltStatement;
  cashFlow: CashFlowStatement;
  tenantName?: string | null;
  companyTag?: string | null;
  generatedAt?: string | null;
  budgetComparison?: PackageBudgetComparison | null;
}): Buffer {
  const ctx: StatementPdfContext = {
    tenantName: input.tenantName,
    companyTag: input.companyTag,
    generatedAt: input.generatedAt,
  };
  const coverMeta = input.pl.asOf.label + "  ·  " + scopeLine(ctx) + "  ·  Prepared " + preparedLabel(ctx.generatedAt);
  const cover = flowForMeta(coverMeta);
  writeCover(cover, {
    pl: input.pl,
    bs: input.bs,
    cashFlow: input.cashFlow,
    ctx: ctx,
    budget: input.budgetComparison || null,
  });
  stampPages(cover.pages, {
    title: "FINANCIAL STATEMENTS",
    meta: coverMeta,
    ctx: ctx,
  });

  const plMeta = statementMeta(input.pl);
  const pl = flowForMeta(plMeta);
  startPage(pl);
  writeBuiltStatement(pl, input.pl);
  stampPages(pl.pages, { title: "PROFIT & LOSS", meta: plMeta, ctx: ctx });

  const bsMeta = statementMeta(input.bs);
  const bs = flowForMeta(bsMeta);
  startPage(bs);
  writeBuiltStatement(bs, input.bs);
  stampPages(bs.pages, { title: "BALANCE SHEET", meta: bsMeta, ctx: ctx });

  const cfMeta = cashFlowMeta(input.cashFlow, input.pl.layoutName);
  const cf = flowForMeta(cfMeta);
  startPage(cf);
  writeCashFlow(cf, input.cashFlow);
  stampPages(cf.pages, {
    title: "CASH FLOW STATEMENT",
    meta: cfMeta,
    ctx: ctx,
  });

  const pages = cover.pages.concat(pl.pages, bs.pages, cf.pages);
  if (input.budgetComparison) {
    const budgetMeta =
      (input.budgetComparison.hasBudget
        ? input.budgetComparison.budgetName + "  ·  " + input.budgetComparison.periodLabel
        : "insufficient data") + "  ·  Actual vs Budget";
    const budget = flowForMeta(budgetMeta);
    startPage(budget);
    writeBudgetComparison(budget, input.budgetComparison);
    stampPages(budget.pages, {
      title: "BUDGET COMPARISON",
      meta: budgetMeta,
      ctx: ctx,
    });
    return assemblePdf(pages.concat(budget.pages));
  }
  return assemblePdf(pages);
}

export { statementPackageFilename };
