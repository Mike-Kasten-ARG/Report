import { COLLECTIONS_PRODUCT_NAME } from "../brand";
import {
  formatDaysPastDue,
  formatLetterDate,
  formatLetterMoney,
  letterSenderName,
  letterSourceLabel,
} from "./letterFormat";
import {
  fillLetterText,
  printPackTemplate,
  type CollectionLetterTemplate,
  type CollectionLetterType,
} from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";
import { fitLetterLogo, type LetterPdfLogo } from "./pdfImage";

export { formatLetterDate, formatLetterMoney, letterSenderName } from "./letterFormat";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 54;
const MARGIN_TOP = 42;
const MARGIN_BOTTOM = 46;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_H = 36;
const ACCENT_W = 5;

type RGB = [number, number, number];

/** Print-safe charcoal / navy. Dark enough to hold in B&W. */
const INK: RGB = [0.11, 0.13, 0.16];
const MUTED: RGB = [0.32, 0.35, 0.38];
const NAVY: RGB = [0.1, 0.18, 0.3];
const RULE: RGB = [0.2, 0.24, 0.3];
const HAIR: RGB = [0.62, 0.65, 0.68];
const WASH: RGB = [0.93, 0.94, 0.95];
const AMOUNT_WASH: RGB = [0.9, 0.92, 0.94];

type FontId = "F1" | "F2" | "F3";
type Align = "left" | "right" | "center";

type DrawOp =
  | { kind: "text"; x: number; y: number; text: string; size: number; font: FontId; color: RGB }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; weight: number; color: RGB }
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill?: RGB; stroke?: RGB; weight?: number };

type TextRun = { text: string; size: number; font?: FontId; color?: RGB; align?: Align };

type ContentBlock =
  | { type: "gap"; h: number }
  | { type: "rule"; weight?: number; color?: RGB; h?: number }
  | { type: "text"; runs: TextRun[]; leading: number }
  | { type: "para"; text: string; size: number; font?: FontId; color?: RGB; leading: number }
  | { type: "invoice"; invoice: LetterInvoice; values: ReturnType<typeof invoiceValues> }
  | { type: "cta"; sender: string; balance: string };

type PageModel = {
  ops: DrawOp[];
  letterhead?: LetterPdfLogo | null;
  customerLogo?: LetterPdfLogo | null;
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

function rgbOp(color: RGB, fill: boolean) {
  return color[0].toFixed(3) + " " + color[1].toFixed(3) + " " + color[2].toFixed(3) + (fill ? " rg" : " RG");
}

/** Helvetica / Helvetica-Bold approximate widths (em / 1000). Good enough for wrap + right-align. */
function glyphWidth(ch: string, bold: boolean) {
  const c = ch.length ? ch : " ";
  const code = c.charCodeAt(0);
  if (code === 32) return bold ? 278 : 278;
  if (code >= 48 && code <= 57) return 556;
  if (c === "$" || c === "#" || c === "%") return 556;
  if (c === "." || c === "," || c === ":" || c === ";") return 278;
  if (c === "-" || c === "_" || c === "/") return 333;
  if (c === "(" || c === ")") return 333;
  if (c === "&") return bold ? 722 : 667;
  if (code >= 65 && code <= 90) {
    if (c === "I") return 278;
    if (c === "J") return 500;
    if (c === "F" || c === "L" || c === "T") return bold ? 611 : 556;
    if (c === "M") return 833;
    if (c === "W") return 944;
    return bold ? 722 : 667;
  }
  if (code >= 97 && code <= 122) {
    if (c === "i" || c === "j" || c === "l") return 222;
    if (c === "f" || c === "t") return 278;
    if (c === "r") return 333;
    if (c === "m" || c === "w") return bold ? 833 : 722;
    return bold ? 611 : 556;
  }
  return bold ? 611 : 556;
}

function textWidth(text: string, size: number, bold?: boolean) {
  const raw = toWinAnsi(text);
  let w = 0;
  for (let i = 0; i < raw.length; i++) w += glyphWidth(raw[i], !!bold);
  return (w * size) / 1000;
}

function wrapToWidth(text: string, maxWidth: number, size: number, bold?: boolean) {
  const raw = toWinAnsi(String(text || "")).replace(/\s+/g, " ").trim();
  if (!raw) return [""];
  const words = raw.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (cur && textWidth(next, size, bold) > maxWidth) {
      lines.push(cur);
      cur = words[i];
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function invoiceValues(invoice: LetterInvoice) {
  return {
    invoiceId: invoice.invoiceId || "-",
    customerName: invoice.customerName || invoice.customerId || "Customer",
    invoiceDate: formatLetterDate(invoice.invoiceDate),
    dueDate: formatLetterDate(invoice.dueDate),
    balance: formatLetterMoney(invoice.balance),
    daysPastDue: String(Math.max(0, invoice.daysPastDue || 0)),
  };
}

function logoDest(logo?: LetterPdfLogo | null, maxW?: number, maxH?: number) {
  if (!logo || !logo.bytes || !logo.bytes.length || logo.width <= 0 || logo.height <= 0) return null;
  const dest = fitLetterLogo(logo.width, logo.height, maxW, maxH);
  if (dest.w <= 0 || dest.h <= 0) return null;
  return dest;
}

function usableLogo(logo?: LetterPdfLogo | null): LetterPdfLogo | null {
  if (!logo || !logo.bytes || !logo.bytes.length || logo.width <= 0 || logo.height <= 0) return null;
  return logo;
}

function headerBandHeight(letterhead?: LetterPdfLogo | null, customerLogo?: LetterPdfLogo | null) {
  const company = logoDest(letterhead, 158, 50);
  const customer = logoDest(customerLogo, 108, 38);
  const logoH = Math.max(company ? company.h : 0, customer ? customer.h : 0, 28);
  return logoH + 28;
}

function invoiceBlockHeight(invoice: LetterInvoice) {
  let h = 18 + 22 + 28;
  if (invoice.terms) h += 14;
  if (!invoice.found) h += 16;
  return h + 10;
}

function measureBlock(block: ContentBlock): number {
  if (block.type === "gap") return block.h;
  if (block.type === "rule") return block.h || 10;
  if (block.type === "text") return block.leading;
  if (block.type === "para") {
    const lines = wrapToWidth(block.text, CONTENT_W, block.size, block.font === "F2");
    return Math.max(block.leading, lines.length * block.leading);
  }
  if (block.type === "invoice") return invoiceBlockHeight(block.invoice);
  if (block.type === "cta") return 42;
  return 0;
}

function alignedX(text: string, size: number, bold: boolean, align: Align | undefined, x: number, width: number) {
  if (align === "right") return x + width - textWidth(text, size, bold);
  if (align === "center") return x + (width - textWidth(text, size, bold)) / 2;
  return x;
}

function drawTextRun(ops: DrawOp[], run: TextRun, yBaseline: number, x = MARGIN_X, width = CONTENT_W) {
  const font: FontId = run.font || "F1";
  const size = run.size;
  const bold = font === "F2";
  const text = toWinAnsi(run.text);
  if (!text) return;
  ops.push({
    kind: "text",
    x: alignedX(text, size, bold, run.align, x, width),
    y: yBaseline,
    text: text,
    size: size,
    font: font,
    color: run.color || INK,
  });
}

function drawInvoiceTable(
  ops: DrawOp[],
  top: number,
  invoice: LetterInvoice,
  values: ReturnType<typeof invoiceValues>
) {
  const h = invoiceBlockHeight(invoice);
  const boxH = h - 10;
  const x = MARGIN_X;
  const w = CONTENT_W;
  ops.push({ kind: "rect", x: x, y: top - boxH, w: w, h: boxH, stroke: RULE, weight: 0.9 });
  ops.push({ kind: "rect", x: x, y: top - 18, w: w, h: 18, fill: WASH });
  ops.push({ kind: "line", x1: x, y1: top - 18, x2: x + w, y2: top - 18, weight: 0.6, color: HAIR });

  const cols = [
    { label: "INVOICE", key: "invoice", w: 128, align: "left" as Align },
    { label: "DATE", key: "date", w: 100, align: "left" as Align },
    { label: "DUE", key: "due", w: 100, align: "left" as Align },
    { label: "PAST DUE", key: "past", w: 84, align: "left" as Align },
    { label: "BALANCE", key: "bal", w: 76, align: "right" as Align },
  ];
  let cx = x + 8;
  const headY = top - 13;
  for (let i = 0; i < cols.length; i++) {
    drawTextRun(
      ops,
      { text: cols[i].label, size: 7.5, font: "F2", color: MUTED, align: cols[i].align },
      headY,
      cx,
      cols[i].w
    );
    cx += cols[i].w;
  }

  const cells = [
    "Invoice " + values.invoiceId,
    values.invoiceDate,
    values.dueDate,
    formatDaysPastDue(invoice.daysPastDue),
    values.balance,
  ];
  cx = x + 8;
  const rowY = top - 36;
  for (let i = 0; i < cols.length; i++) {
    const bold = i === 0 || i === 4;
    drawTextRun(
      ops,
      { text: cells[i], size: 9.5, font: bold ? "F2" : "F1", color: INK, align: cols[i].align },
      rowY,
      cx,
      cols[i].w
    );
    cx += cols[i].w;
  }

  let y = top - 48;
  if (invoice.terms) {
    drawTextRun(ops, { text: "Terms: " + invoice.terms, size: 8.5, color: MUTED }, y, x + 10, w - 20);
    y -= 14;
  }
  if (!invoice.found) {
    drawTextRun(
      ops,
      {
        text: "Open AR row was not found for this invoice id. The letter still prints for the selection.",
        size: 8,
        font: "F3",
        color: MUTED,
      },
      y,
      x + 10,
      w - 20
    );
    y -= 14;
  }

  const amountTop = top - boxH + 28;
  ops.push({ kind: "rect", x: x, y: top - boxH, w: w, h: 28, fill: AMOUNT_WASH });
  ops.push({ kind: "line", x1: x, y1: top - boxH + 28, x2: x + w, y2: top - boxH + 28, weight: 0.7, color: RULE });
  drawTextRun(ops, { text: "AMOUNT DUE", size: 8, font: "F2", color: MUTED, align: "right" }, amountTop - 10, x, w - 118);
  drawTextRun(ops, { text: values.balance, size: 13, font: "F2", color: NAVY, align: "right" }, amountTop - 11, x, w - 12);
  return h;
}

function drawCta(ops: DrawOp[], top: number, sender: string, balance: string) {
  const h = 36;
  ops.push({ kind: "rect", x: MARGIN_X, y: top - h, w: CONTENT_W, h: h, stroke: NAVY, weight: 1.1 });
  ops.push({ kind: "rect", x: MARGIN_X, y: top - h, w: 4, h: h, fill: NAVY });
  drawTextRun(ops, { text: "PLEASE REMIT", size: 7.5, font: "F2", color: NAVY }, top - 14, MARGIN_X + 14, CONTENT_W - 24);
  drawTextRun(
    ops,
    {
      text: balance + "  to  " + sender + "  upon receipt of this letter.",
      size: 10,
      font: "F2",
      color: INK,
    },
    top - 28,
    MARGIN_X + 14,
    CONTENT_W - 24
  );
  return 42;
}

function drawBlock(ops: DrawOp[], block: ContentBlock, top: number): number {
  if (block.type === "gap") return block.h;
  if (block.type === "rule") {
    const y = top - 4;
    ops.push({
      kind: "line",
      x1: MARGIN_X,
      y1: y,
      x2: MARGIN_X + CONTENT_W,
      y2: y,
      weight: block.weight || 0.6,
      color: block.color || HAIR,
    });
    return block.h || 10;
  }
  if (block.type === "text") {
    for (let i = 0; i < block.runs.length; i++) {
      drawTextRun(ops, block.runs[i], top - block.leading + 3);
    }
    return block.leading;
  }
  if (block.type === "para") {
    const bold = block.font === "F2";
    const lines = wrapToWidth(block.text, CONTENT_W, block.size, bold);
    let y = top - block.leading + 4;
    for (let i = 0; i < lines.length; i++) {
      drawTextRun(ops, { text: lines[i], size: block.size, font: block.font, color: block.color }, y);
      y -= block.leading;
    }
    return lines.length * block.leading;
  }
  if (block.type === "invoice") return drawInvoiceTable(ops, top, block.invoice, block.values);
  if (block.type === "cta") return drawCta(ops, top, block.sender, block.balance);
  return 0;
}

function drawHeaderChrome(
  ops: DrawOp[],
  opts: {
    sender: string;
    tenantName: string;
    letterhead?: LetterPdfLogo | null;
    customerLogo?: LetterPdfLogo | null;
    compact?: boolean;
    continued?: string;
  }
) {
  const headerH = opts.compact ? 28 : headerBandHeight(opts.letterhead, opts.customerLogo);
  const top = PAGE_H - MARGIN_TOP;
  ops.push({ kind: "rect", x: 0, y: 0, w: ACCENT_W, h: PAGE_H, fill: NAVY });
  ops.push({ kind: "rect", x: 0, y: PAGE_H - 6, w: PAGE_W, h: 6, fill: NAVY });

  const company = logoDest(opts.letterhead, 158, 50);
  const customer = logoDest(opts.customerLogo, 108, 38);
  const textLeft = company && !opts.compact ? MARGIN_X + company.w + 12 : MARGIN_X;
  const nameY = top - (company && !opts.compact ? Math.min(18, company.h * 0.45) : 16);

  if (opts.compact) {
    drawTextRun(ops, { text: opts.sender, size: 10, font: "F2", color: NAVY }, top - 12);
    if (opts.continued) {
      drawTextRun(ops, { text: opts.continued, size: 8, font: "F3", color: MUTED, align: "right" }, top - 12);
    }
  } else {
    drawTextRun(ops, { text: opts.sender, size: 16, font: "F2", color: NAVY }, nameY, textLeft, CONTENT_W - (customer ? customer.w + 16 : 0));
    drawTextRun(
      ops,
      { text: "Collections correspondence", size: 8, font: "F3", color: MUTED },
      nameY - 13,
      textLeft,
      CONTENT_W
    );
    if (opts.tenantName && opts.tenantName !== opts.sender) {
      drawTextRun(ops, { text: opts.tenantName, size: 8, color: MUTED }, nameY - 24, textLeft, CONTENT_W);
    }
  }

  const ruleY = PAGE_H - MARGIN_TOP - headerH + 8;
  ops.push({ kind: "line", x1: MARGIN_X, y1: ruleY + 2.2, x2: MARGIN_X + CONTENT_W, y2: ruleY + 2.2, weight: 1.6, color: NAVY });
  ops.push({ kind: "line", x1: MARGIN_X, y1: ruleY, x2: MARGIN_X + CONTENT_W, y2: ruleY, weight: 0.45, color: HAIR });
  return headerH;
}

function drawFooter(
  ops: DrawOp[],
  opts: { typeName: string; sourceLabel: string; asOf: string; page: number; pages: number }
) {
  const y = MARGIN_BOTTOM;
  ops.push({ kind: "line", x1: MARGIN_X, y1: y + 22, x2: MARGIN_X + CONTENT_W, y2: y + 22, weight: 0.7, color: RULE });
  drawTextRun(
    ops,
    {
      text: COLLECTIONS_PRODUCT_NAME + "  ·  Print pack  ·  " + opts.typeName + "  ·  " + opts.sourceLabel + "  ·  not emailed",
      size: 7,
      font: "F3",
      color: MUTED,
    },
    y + 10
  );
  drawTextRun(
    ops,
    {
      text: formatLetterDate(opts.asOf) + "   ·   " + opts.page + " of " + opts.pages,
      size: 7,
      color: MUTED,
      align: "right",
    },
    y + 10
  );
}

function letterBlocks(opts: {
  type: CollectionLetterType;
  template: CollectionLetterTemplate;
  invoice: LetterInvoice;
  asOf: string;
  sender: string;
}): ContentBlock[] {
  const invoice = opts.invoice;
  const values = invoiceValues(invoice);
  const template = opts.template;
  const blocks: ContentBlock[] = [];

  blocks.push({ type: "gap", h: 10 });
  blocks.push({
    type: "text",
    leading: 13,
    runs: [{ text: formatLetterDate(opts.asOf), size: 10, align: "right", color: INK }],
  });
  blocks.push({
    type: "text",
    leading: 12,
    runs: [{ text: "Invoice " + values.invoiceId, size: 9, font: "F2", align: "right", color: MUTED }],
  });
  if (invoice.customerId) {
    blocks.push({
      type: "text",
      leading: 12,
      runs: [{ text: "Account " + invoice.customerId, size: 9, align: "right", color: MUTED }],
    });
  }
  blocks.push({ type: "gap", h: 16 });

  blocks.push({
    type: "text",
    leading: 11,
    runs: [{ text: "TO", size: 7.5, font: "F2", color: MUTED }],
  });
  blocks.push({ type: "para", text: values.customerName, size: 12, font: "F2", color: INK, leading: 15 });
  if (invoice.customerId) {
    blocks.push({ type: "para", text: "Customer # " + invoice.customerId, size: 9.5, color: MUTED, leading: 12 });
  }
  if (invoice.shipto) {
    blocks.push({ type: "para", text: invoice.shipto, size: 9.5, color: MUTED, leading: 12 });
  }
  const loc: string[] = [];
  if (invoice.branch) loc.push("Branch " + invoice.branch);
  if (invoice.salesman) loc.push("Sales " + invoice.salesman);
  if (loc.length) {
    blocks.push({ type: "para", text: loc.join("   ·   "), size: 8.5, color: MUTED, leading: 12 });
  }

  blocks.push({ type: "gap", h: 14 });
  blocks.push({ type: "rule", weight: 0.5, color: HAIR, h: 12 });
  blocks.push({
    type: "text",
    leading: 12,
    runs: [{ text: opts.type.name.toUpperCase(), size: 8, font: "F2", color: NAVY }],
  });
  blocks.push({
    type: "para",
    text: "RE:  " + fillLetterText(template.subject, values),
    size: 12,
    font: "F2",
    color: INK,
    leading: 16,
  });
  blocks.push({ type: "gap", h: 8 });

  if (template.greeting) {
    blocks.push({ type: "para", text: template.greeting, size: 11, color: INK, leading: 15 });
    blocks.push({ type: "gap", h: 8 });
  }
  for (let i = 0; i < template.paragraphs.length; i++) {
    blocks.push({
      type: "para",
      text: fillLetterText(template.paragraphs[i], values),
      size: 11,
      color: INK,
      leading: 15,
    });
    blocks.push({ type: "gap", h: 9 });
  }

  blocks.push({ type: "gap", h: 4 });
  blocks.push({ type: "invoice", invoice: invoice, values: values });
  blocks.push({ type: "gap", h: 10 });
  blocks.push({ type: "cta", sender: opts.sender, balance: values.balance });
  blocks.push({ type: "gap", h: 16 });

  const closing = String(template.closing || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  for (let i = 0; i < closing.length; i++) {
    const line = closing[i].trim();
    if (!line) {
      blocks.push({ type: "gap", h: 8 });
      continue;
    }
    blocks.push({
      type: "para",
      text: line,
      size: i === 0 ? 11 : 10,
      font: i === 1 ? "F2" : "F1",
      color: INK,
      leading: i === 0 ? 15 : 13,
    });
  }
  return blocks;
}

function paginateLetter(opts: {
  blocks: ContentBlock[];
  sender: string;
  tenantName: string;
  typeName: string;
  sourceLabel: string;
  asOf: string;
  letterhead?: LetterPdfLogo | null;
  customerLogo?: LetterPdfLogo | null;
  continuedLabel?: string;
}): PageModel[] {
  const pages: PageModel[] = [];
  let index = 0;
  while (index < opts.blocks.length || pages.length === 0) {
    const pageIndex = pages.length;
    const compact = pageIndex > 0;
    const headerH = compact ? 28 : headerBandHeight(opts.letterhead, opts.customerLogo);
    const ops: DrawOp[] = [];
    drawHeaderChrome(ops, {
      sender: opts.sender,
      tenantName: opts.tenantName,
      letterhead: compact ? null : opts.letterhead,
      customerLogo: compact ? null : opts.customerLogo,
      compact: compact,
      continued: compact ? opts.continuedLabel : undefined,
    });
    let y = PAGE_H - MARGIN_TOP - headerH - 6;
    const minY = MARGIN_BOTTOM + FOOTER_H + 8;
    if (compact && index < opts.blocks.length) {
      const noteH = 14;
      if (y - noteH > minY) {
        drawTextRun(ops, { text: "continued", size: 8, font: "F3", color: MUTED }, y - 10);
        y -= noteH;
      }
    }
    if (index >= opts.blocks.length && pages.length === 0) {
      drawTextRun(ops, { text: "No invoices were selected.", size: 11, color: INK }, y - 16);
    }
    while (index < opts.blocks.length) {
      const block = opts.blocks[index];
      const h = measureBlock(block);
      if (y - h < minY && y < PAGE_H - MARGIN_TOP - headerH - 20) break;
      const used = drawBlock(ops, block, y);
      y -= used;
      index += 1;
    }
    pages.push({
      ops: ops,
      letterhead: compact ? null : opts.letterhead,
      customerLogo: compact ? null : opts.customerLogo,
      headerH: headerH,
    });
    if (index >= opts.blocks.length) break;
    if (pages.length > 20) break;
  }
  for (let i = 0; i < pages.length; i++) {
    drawFooter(pages[i].ops, {
      typeName: opts.typeName,
      sourceLabel: opts.sourceLabel,
      asOf: opts.asOf,
      page: i + 1,
      pages: pages.length,
    });
  }
  return pages;
}

function drawLogo(ops: string[], name: string, dest: { w: number; h: number }, x: number, y: number) {
  ops.push("q");
  ops.push(dest.w.toFixed(2) + " 0 0 " + dest.h.toFixed(2) + " " + x.toFixed(2) + " " + y.toFixed(2) + " cm");
  ops.push("/" + name + " Do");
  ops.push("Q");
}

function serializePage(
  page: PageModel,
  opts?: { letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null }
) {
  const out: string[] = [];
  const letterhead = opts && opts.letterhead;
  const customerLogo = opts && opts.customerLogo;
  const company = logoDest(letterhead, 158, 50);
  if (company) {
    drawLogo(out, "ImL", company, MARGIN_X, PAGE_H - MARGIN_TOP - company.h);
  }
  const customer = logoDest(customerLogo, 108, 38);
  if (customer) {
    drawLogo(out, "ImC", customer, PAGE_W - MARGIN_X - customer.w, PAGE_H - MARGIN_TOP - customer.h);
  }
  for (let i = 0; i < page.ops.length; i++) {
    const op = page.ops[i];
    if (op.kind === "rect") {
      if (op.fill) {
        out.push(rgbOp(op.fill, true));
        out.push(op.x.toFixed(2) + " " + op.y.toFixed(2) + " " + op.w.toFixed(2) + " " + op.h.toFixed(2) + " re");
        out.push("f");
      }
      if (op.stroke) {
        out.push(rgbOp(op.stroke, false));
        out.push((op.weight || 0.8).toFixed(2) + " w");
        out.push(op.x.toFixed(2) + " " + op.y.toFixed(2) + " " + op.w.toFixed(2) + " " + op.h.toFixed(2) + " re");
        out.push("S");
      }
    } else if (op.kind === "line") {
      out.push(rgbOp(op.color, false));
      out.push(op.weight.toFixed(2) + " w");
      out.push(op.x1.toFixed(2) + " " + op.y1.toFixed(2) + " m");
      out.push(op.x2.toFixed(2) + " " + op.y2.toFixed(2) + " l");
      out.push("S");
    } else {
      out.push(rgbOp(op.color, true));
      out.push("BT");
      out.push("/" + op.font + " " + op.size.toFixed(2) + " Tf");
      out.push("1 0 0 1 " + op.x.toFixed(2) + " " + op.y.toFixed(2) + " Tm");
      out.push("(" + pdfEscape(op.text) + ") Tj");
      out.push("ET");
    }
  }
  return out.join("\n");
}

type PdfObject = { text: string } | { dict: string; stream: Buffer };

function assemblePdfObjects(objects: PdfObject[]): Buffer {
  const parts: Buffer[] = [];
  const offsets = [0];
  let size = 0;
  function push(data: Buffer) {
    parts.push(data);
    size += data.length;
  }
  push(Buffer.from("%PDF-1.4\n", "utf8"));
  for (let i = 0; i < objects.length; i++) {
    offsets.push(size);
    const obj = objects[i];
    if ("stream" in obj) {
      push(Buffer.from(String(i + 1) + " 0 obj\n" + obj.dict + "\nstream\n", "utf8"));
      push(obj.stream);
      push(Buffer.from("\nendstream\nendobj\n", "utf8"));
    } else {
      push(Buffer.from(String(i + 1) + " 0 obj\n" + obj.text + "\nendobj\n", "utf8"));
    }
  }
  let xrefBlock = "xref\n0 " + (objects.length + 1) + "\n";
  xrefBlock += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    xrefBlock += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  xrefBlock +=
    "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + size + "\n%%EOF\n";
  push(Buffer.from(xrefBlock, "utf8"));
  return Buffer.concat(parts);
}

function imageObject(logo: LetterPdfLogo): PdfObject {
  return {
    dict:
      "<< /Type /XObject /Subtype /Image /Width " +
      Math.round(logo.width) +
      " /Height " +
      Math.round(logo.height) +
      " /ColorSpace /" +
      logo.colorSpace +
      " /BitsPerComponent 8 /Filter /" +
      logo.filter +
      " /Length " +
      logo.bytes.length +
      " >>",
    stream: logo.bytes,
  };
}

function assemblePdf(
  pages: { content: string; letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null }[]
): Buffer {
  const pageCount = pages.length || 1;
  const font1 = 3 + pageCount * 2;
  const font2 = 4 + pageCount * 2;
  const font3 = 5 + pageCount * 2;
  const firstImageId = 6 + pageCount * 2;
  const objects: PdfObject[] = [];
  objects.push({ text: "<< /Type /Catalog /Pages 2 0 R >>" });
  const kidRefs: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    kidRefs.push(3 + i * 2 + " 0 R");
  }
  objects.push({ text: "<< /Type /Pages /Kids [" + kidRefs.join(" ") + "] /Count " + pageCount + " >>" });
  const pageImages: { letterheadId: number | null; customerId: number | null }[] = [];
  let nextImageId = firstImageId;
  for (let i = 0; i < pageCount; i++) {
    const letterhead = usableLogo(pages[i] && pages[i].letterhead);
    const customerLogo = usableLogo(pages[i] && pages[i].customerLogo);
    pageImages.push({
      letterheadId: letterhead ? nextImageId++ : null,
      customerId: customerLogo ? nextImageId++ : null,
    });
  }
  for (let i = 0; i < pageCount; i++) {
    const content = (pages[i] && pages[i].content) || "";
    const contentId = 4 + i * 2;
    const ids = pageImages[i];
    const xParts: string[] = [];
    if (ids.letterheadId != null) xParts.push("/ImL " + ids.letterheadId + " 0 R");
    if (ids.customerId != null) xParts.push("/ImC " + ids.customerId + " 0 R");
    const xObject = xParts.length ? " /XObject << " + xParts.join(" ") + " >>" : "";
    objects.push({
      text:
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
        " 0 R /F3 " +
        font3 +
        " 0 R >>" +
        xObject +
        " >> >>",
    });
    objects.push({
      text: "<< /Length " + Buffer.byteLength(content, "utf8") + " >>\nstream\n" + content + "\nendstream",
    });
  }
  objects.push({ text: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" });
  objects.push({ text: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>" });
  objects.push({ text: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>" });
  for (let i = 0; i < pageCount; i++) {
    const letterhead = usableLogo(pages[i] && pages[i].letterhead);
    const customerLogo = usableLogo(pages[i] && pages[i].customerLogo);
    if (letterhead) objects.push(imageObject(letterhead));
    if (customerLogo) objects.push(imageObject(customerLogo));
  }
  return assemblePdfObjects(objects);
}

export function letterPdfFilename(type: CollectionLetterType, asOf: string) {
  const day = String(asOf || new Date().toISOString().slice(0, 10)).slice(0, 10);
  return "collections-" + type.key + "-" + day + ".pdf";
}

export function buildCollectionLetterPdf(opts: {
  type: CollectionLetterType;
  template?: CollectionLetterTemplate;
  invoices: LetterInvoice[];
  asOf?: string;
  tenantName?: string;
  /** Company sender on the letterhead (e.g. Y&B). Falls back to tenant name, then MCubed Collections. */
  senderName?: string | null;
  /** Company letterhead image for the document. Distinct from per-customer logos. */
  letterhead?: LetterPdfLogo | null;
  /** Per-customer logos. Missing / invalid → page prints without that image. */
  logos?: Record<string, LetterPdfLogo | null | undefined> | null;
}): Buffer {
  const asOf = String(opts.asOf || new Date().toISOString().slice(0, 10));
  const tenantName = String(opts.tenantName || "").trim();
  const sender = letterSenderName(opts.senderName, tenantName);
  const invoices = Array.isArray(opts.invoices) && opts.invoices.length ? opts.invoices : [];
  const logos = opts.logos || {};
  const letterhead = usableLogo(opts.letterhead);
  const template = opts.template || printPackTemplate(opts.type, null);
  const sourceLabel = letterSourceLabel(template.source);
  const built: { content: string; letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null }[] = [];

  if (!invoices.length) {
    const pages = paginateLetter({
      blocks: [
        { type: "gap", h: 12 },
        { type: "para", text: "No invoices were selected.", size: 11, color: INK, leading: 16 },
      ],
      sender: sender,
      tenantName: tenantName,
      typeName: opts.type.name,
      sourceLabel: sourceLabel,
      asOf: asOf,
      letterhead: letterhead,
    });
    for (let i = 0; i < pages.length; i++) {
      built.push({
        content: serializePage(pages[i], { letterhead: pages[i].letterhead, customerLogo: pages[i].customerLogo }),
        letterhead: pages[i].letterhead,
        customerLogo: pages[i].customerLogo,
      });
    }
    return assemblePdf(built);
  }

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    const customerId = String(invoice.customerId || "").trim();
    const customerLogo = customerId ? usableLogo(logos[customerId]) : null;
    const pages = paginateLetter({
      blocks: letterBlocks({
        type: opts.type,
        template: template,
        invoice: invoice,
        asOf: asOf,
        sender: sender,
      }),
      sender: sender,
      tenantName: tenantName,
      typeName: opts.type.name,
      sourceLabel: sourceLabel,
      asOf: asOf,
      letterhead: letterhead,
      customerLogo: customerLogo,
      continuedLabel: "Invoice " + (invoice.invoiceId || "") + "  ·  continued",
    });
    for (let p = 0; p < pages.length; p++) {
      built.push({
        content: serializePage(pages[p], {
          letterhead: pages[p].letterhead,
          customerLogo: pages[p].customerLogo,
        }),
        letterhead: pages[p].letterhead,
        customerLogo: pages[p].customerLogo,
      });
    }
  }
  return assemblePdf(built);
}
