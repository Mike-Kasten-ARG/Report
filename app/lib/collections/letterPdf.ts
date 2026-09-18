import {
  fillLetterText,
  printPackTemplate,
  type CollectionLetterTemplate,
  type CollectionLetterType,
  type LetterFillValues,
} from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";
import { promiseNotesForInvoices, type LetterPromiseNote } from "./letterPromiseNotes";
import { fitLetterLogo, type LetterPdfLogo } from "./pdfImage";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 50;
const MARGIN_TOP = 44;
const MARGIN_BOTTOM = 50;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const HEADER_RULE = 1.4;
const FOOTER_H = 36;

type TextAlign = "left" | "right" | "center";
type Typeface = "sans" | "serif";

type DrawOp =
  | {
      t: "text";
      x: number;
      y: number;
      text: string;
      size: number;
      bold?: boolean;
      face?: Typeface;
      gray?: number;
      align?: TextAlign;
    }
  | { t: "rule"; x: number; y: number; w: number; lw?: number; gray?: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; fill?: number; stroke?: number; lw?: number }
  | { t: "logo"; name: "ImL" | "ImC"; dest: { w: number; h: number }; x: number; y: number };

type Block = {
  height: number;
  draw: (ops: DrawOp[], yTop: number) => void;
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
  return toWinAnsi(value).length * size * (bold ? 0.58 : 0.5);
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

function clipToWidth(text: string, size: number, maxW: number, bold?: boolean) {
  const raw = toWinAnsi(String(text || ""));
  if (textWidth(raw, size, bold) <= maxW) return raw;
  let out = raw;
  while (out.length > 1 && textWidth(out + "...", size, bold) > maxW) {
    out = out.slice(0, -1);
  }
  return out + "...";
}

function money(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function displayDate(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "—";
  const iso = raw.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const y = Number(iso.slice(0, 4));
    const m = Number(iso.slice(5, 7));
    const d = Number(iso.slice(8, 10));
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return months[m - 1] + " " + d + ", " + y;
    }
  }
  return raw;
}

export function letterSenderName(senderName?: string | null, tenantName?: string | null) {
  return String(senderName || "").trim() || String(tenantName || "").trim() || "MCubed Collections";
}

function letterCta(type: CollectionLetterType, total: number) {
  const key = String(type.key || type.id || "").toLowerCase();
  const amount = money(total);
  if (key === "final-notice") {
    return "Please remit " + amount + " in full upon receipt of this letter.";
  }
  if (key === "past-due") {
    return "Please remit the past-due balance of " + amount + " immediately.";
  }
  if (key === "reminder") {
    return "Please remit " + amount + " at your earliest convenience.";
  }
  return "Please remit " + amount + " upon receipt.";
}

function pdfY(fromTop: number) {
  return PAGE_H - fromTop;
}

function fontName(face: Typeface | undefined, bold?: boolean) {
  if (face === "serif") return bold ? "F4" : "F3";
  return bold ? "F2" : "F1";
}

function emitOps(ops: DrawOp[]) {
  const out: string[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.t === "logo") {
      out.push("q");
      out.push(op.dest.w + " 0 0 " + op.dest.h + " " + op.x + " " + op.y + " cm");
      out.push("/" + op.name + " Do");
      out.push("Q");
      continue;
    }
    if (op.t === "rule") {
      const gray = op.gray == null ? 0 : op.gray;
      out.push(gray + " G");
      out.push((op.lw == null ? 0.8 : op.lw) + " w");
      out.push(op.x + " " + op.y + " m");
      out.push(op.x + op.w + " " + op.y + " l");
      out.push("S");
      continue;
    }
    if (op.t === "rect") {
      if (op.fill != null) {
        out.push(op.fill + " g");
        out.push(op.x + " " + op.y + " " + op.w + " " + op.h + " re");
        out.push("f");
      }
      if (op.stroke != null) {
        out.push(op.stroke + " G");
        out.push((op.lw == null ? 1 : op.lw) + " w");
        out.push(op.x + " " + op.y + " " + op.w + " " + op.h + " re");
        out.push("S");
      }
      continue;
    }
    const gray = op.gray == null ? 0 : op.gray;
    let x = op.x;
    const width = textWidth(op.text, op.size, op.bold);
    if (op.align === "right") x = op.x - width;
    if (op.align === "center") x = op.x - width / 2;
    out.push("BT");
    out.push("/" + fontName(op.face, op.bold) + " " + op.size + " Tf");
    out.push(gray + " g");
    out.push("1 0 0 1 " + x + " " + op.y + " Tm");
    out.push("(" + pdfEscape(op.text) + ") Tj");
    out.push("ET");
  }
  return out.join("\n");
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

function headerHeight(letterhead?: LetterPdfLogo | null, customerLogo?: LetterPdfLogo | null) {
  const left = logoDest(letterhead, 168, 52);
  const right = logoDest(customerLogo, 132, 46);
  const logoH = Math.max(left ? left.h : 0, right ? right.h : 0);
  return (logoH ? logoH + 10 : 0) + 54;
}

function drawHeader(
  ops: DrawOp[],
  opts: {
    sender: string;
    tenantName: string;
    typeName: string;
    asOf: string;
    continued?: boolean;
    letterhead?: LetterPdfLogo | null;
    customerLogo?: LetterPdfLogo | null;
  }
) {
  let y = MARGIN_TOP;
  const left = logoDest(opts.letterhead, 168, 52);
  const right = logoDest(opts.customerLogo, 132, 46);
  if (left) {
    ops.push({
      t: "logo",
      name: "ImL",
      dest: left,
      x: MARGIN_X,
      y: pdfY(y + left.h),
    });
  }
  if (right) {
    ops.push({
      t: "logo",
      name: "ImC",
      dest: right,
      x: PAGE_W - MARGIN_X - right.w,
      y: pdfY(y + right.h),
    });
  }
  const logoH = Math.max(left ? left.h : 0, right ? right.h : 0);
  if (logoH) y += logoH + 10;
  ops.push({
    t: "text",
    x: MARGIN_X,
    y: pdfY(y + 14),
    text: clipToWidth(opts.sender, 16, CONTENT_W - 8, true),
    size: 16,
    bold: true,
    face: "serif",
  });
  y += 20;
  if (opts.tenantName && opts.tenantName !== opts.sender) {
    ops.push({
      t: "text",
      x: MARGIN_X,
      y: pdfY(y + 9),
      text: clipToWidth(opts.tenantName, 9, CONTENT_W, false),
      size: 9,
      gray: 0.28,
    });
    y += 12;
  }
  ops.push({
    t: "text",
    x: MARGIN_X,
    y: pdfY(y + 9),
    text: "COLLECTIONS",
    size: 8,
    bold: true,
    gray: 0.2,
  });
  const meta = (opts.continued ? "Continued  ·  " : "") + opts.typeName.toUpperCase() + "  ·  " + displayDate(opts.asOf);
  ops.push({
    t: "text",
    x: PAGE_W - MARGIN_X,
    y: pdfY(y + 9),
    text: meta,
    size: 8,
    bold: true,
    align: "right",
    gray: 0.15,
  });
  y += 14;
  ops.push({
    t: "rule",
    x: MARGIN_X,
    y: pdfY(y),
    w: CONTENT_W,
    lw: HEADER_RULE,
    gray: 0,
  });
}

function drawFooter(
  ops: DrawOp[],
  opts: { page: number; of: number; typeName: string; sourceLabel: string; asOf: string }
) {
  const y = PAGE_H - MARGIN_BOTTOM + 18;
  ops.push({
    t: "rule",
    x: MARGIN_X,
    y: y + 12,
    w: CONTENT_W,
    lw: 0.7,
    gray: 0.25,
  });
  ops.push({
    t: "text",
    x: MARGIN_X,
    y: y,
    text:
      "Print pack  ·  " +
      opts.typeName +
      "  ·  " +
      opts.sourceLabel +
      "  ·  not emailed  ·  " +
      opts.asOf,
    size: 7.5,
    gray: 0.28,
  });
  ops.push({
    t: "text",
    x: PAGE_W - MARGIN_X,
    y: y,
    text: "Page " + opts.page + " of " + opts.of,
    size: 7.5,
    bold: true,
    align: "right",
    gray: 0.2,
  });
}

function gap(h: number): Block {
  return {
    height: h,
    draw: function () {},
  };
}

function paraBlock(text: string, size: number, opts?: { bold?: boolean; face?: Typeface; gray?: number }): Block {
  const lines = wrapToWidth(text, size, CONTENT_W, opts && opts.bold);
  const leading = size + 4;
  return {
    height: Math.max(leading, lines.length * leading),
    draw: function (ops, yTop) {
      for (let i = 0; i < lines.length; i++) {
        ops.push({
          t: "text",
          x: MARGIN_X,
          y: pdfY(yTop + (i + 1) * leading - 3),
          text: lines[i],
          size: size,
          bold: !!(opts && opts.bold),
          face: opts && opts.face,
          gray: opts && opts.gray,
        });
      }
    },
  };
}

function sectionLabel(text: string): Block {
  return {
    height: 16,
    draw: function (ops, yTop) {
      ops.push({
        t: "text",
        x: MARGIN_X,
        y: pdfY(yTop + 11),
        text: toWinAnsi(text).toUpperCase(),
        size: 8,
        bold: true,
        gray: 0.18,
      });
      ops.push({
        t: "rule",
        x: MARGIN_X,
        y: pdfY(yTop + 14),
        w: CONTENT_W,
        lw: 0.5,
        gray: 0.45,
      });
    },
  };
}

function twoCol(left: string[], right: string[]): Block {
  const rows = Math.max(left.length, right.length, 1);
  const leading = 13;
  return {
    height: rows * leading + 4,
    draw: function (ops, yTop) {
      for (let i = 0; i < rows; i++) {
        const y = pdfY(yTop + (i + 1) * leading - 2);
        if (left[i]) {
          ops.push({
            t: "text",
            x: MARGIN_X,
            y: y,
            text: clipToWidth(left[i], i === 0 ? 11 : 10, CONTENT_W * 0.55, i === 0),
            size: i === 0 ? 11 : 10,
            bold: i === 0,
            face: i === 0 ? "serif" : "sans",
          });
        }
        if (right[i]) {
          ops.push({
            t: "text",
            x: PAGE_W - MARGIN_X,
            y: y,
            text: clipToWidth(right[i], 9, CONTENT_W * 0.4),
            size: 9,
            align: "right",
            gray: 0.12,
          });
        }
      }
    },
  };
}

const COLS = [
  { key: "invoice", label: "Invoice", x: 0, w: 108, align: "left" as TextAlign },
  { key: "date", label: "Invoice date", x: 108, w: 96, align: "left" as TextAlign },
  { key: "due", label: "Due date", x: 204, w: 96, align: "left" as TextAlign },
  { key: "days", label: "Days PD", x: 300, w: 72, align: "right" as TextAlign },
  { key: "balance", label: "Balance", x: 372, w: CONTENT_W - 372, align: "right" as TextAlign },
];

function tableHeaderBlock(): Block {
  return {
    height: 20,
    draw: function (ops, yTop) {
      const h = 18;
      const y = pdfY(yTop + h);
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h, fill: 0.16 });
      for (let i = 0; i < COLS.length; i++) {
        const col = COLS[i];
        const tx = col.align === "right" ? MARGIN_X + col.x + col.w - 6 : MARGIN_X + col.x + 6;
        ops.push({
          t: "text",
          x: tx,
          y: y + 5.5,
          text: col.label,
          size: 7.5,
          bold: true,
          gray: 1,
          align: col.align,
        });
      }
    },
  };
}

function tableRowBlock(invoice: LetterInvoice, stripe: boolean): Block {
  const cells = [
    invoice.invoiceId || "—",
    displayDate(invoice.invoiceDate),
    displayDate(invoice.dueDate),
    String(Math.max(0, invoice.daysPastDue || 0)),
    money(invoice.balance),
  ];
  return {
    height: 18,
    draw: function (ops, yTop) {
      const h = 17;
      const y = pdfY(yTop + h);
      if (stripe) {
        ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h, fill: 0.94 });
      }
      ops.push({ t: "rule", x: MARGIN_X, y: y, w: CONTENT_W, lw: 0.35, gray: 0.55 });
      for (let i = 0; i < COLS.length; i++) {
        const col = COLS[i];
        const tx = col.align === "right" ? MARGIN_X + col.x + col.w - 6 : MARGIN_X + col.x + 6;
        ops.push({
          t: "text",
          x: tx,
          y: y + 5,
          text: clipToWidth(cells[i], 9, col.w - 10, i === 0 || i === 4),
          size: 9,
          bold: i === 0 || i === 4,
          align: col.align,
        });
      }
    },
  };
}

function tableTotalsBlock(count: number, total: number, terms: string): Block {
  const lines = terms ? 2 : 1;
  return {
    height: 22 + (lines - 1) * 12,
    draw: function (ops, yTop) {
      const h = 20 + (lines - 1) * 12;
      const y = pdfY(yTop + h);
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h, fill: 0.9 });
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h, stroke: 0, lw: 0.9 });
      ops.push({
        t: "text",
        x: MARGIN_X + 8,
        y: y + (lines > 1 ? 16 : 6.5),
        text: "Amount due now  ·  " + count + " invoice" + (count === 1 ? "" : "s"),
        size: 9,
        bold: true,
      });
      if (terms) {
        ops.push({
          t: "text",
          x: MARGIN_X + 8,
          y: y + 5,
          text: "Terms: " + clipToWidth(terms, 8, 220),
          size: 8,
          gray: 0.2,
        });
      }
      ops.push({
        t: "text",
        x: PAGE_W - MARGIN_X - 8,
        y: y + (lines > 1 ? 10 : 6.5),
        text: money(total),
        size: 12,
        bold: true,
        align: "right",
      });
    },
  };
}

function duePromiseBlock(invoices: LetterInvoice[], notes: LetterPromiseNote[]): Block {
  const earliestDue = invoices.reduce(function (acc, row) {
    const due = String(row.dueDate || "").trim();
    if (!due) return acc;
    if (!acc || due < acc) return due;
    return acc;
  }, "");
  const maxDays = invoices.reduce(function (acc, row) {
    return Math.max(acc, row.daysPastDue || 0);
  }, 0);
  const lines = [
    "Oldest due date: " + displayDate(earliestDue || null) + "    Days past due (max): " + maxDays,
  ];
  if (!notes.length) {
    lines.push("No promise to pay is on file for these invoices.");
  } else {
    for (let i = 0; i < notes.length; i++) {
      const note = notes[i];
      const status = note.broken ? "Broken" : note.status === "open" ? "Open" : note.status;
      lines.push(
        "Promise to pay " +
          displayDate(note.followUpAt) +
          "  ·  " +
          status +
          (note.amount ? "  ·  " + money(note.amount) : "")
      );
    }
  }
  const wrapped: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const more = wrapToWidth(lines[i], 9, CONTENT_W - 16);
    for (let j = 0; j < more.length; j++) wrapped.push(more[j]);
  }
  const h = 28 + wrapped.length * 12;
  return {
    height: h,
    draw: function (ops, yTop) {
      const y = pdfY(yTop + h - 2);
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h - 4, stroke: 0, lw: 0.8 });
      ops.push({
        t: "text",
        x: MARGIN_X + 8,
        y: pdfY(yTop + 14),
        text: "DUE / PROMISE",
        size: 8,
        bold: true,
      });
      for (let i = 0; i < wrapped.length; i++) {
        ops.push({
          t: "text",
          x: MARGIN_X + 8,
          y: pdfY(yTop + 28 + i * 12),
          text: wrapped[i],
          size: 9,
        });
      }
    },
  };
}

function ctaBlock(type: CollectionLetterType, total: number, invoiceIds: string[]): Block {
  const headline = "PLEASE REMIT " + money(total);
  const detail = letterCta(type, total) + " Reference invoice(s) " + invoiceIds.join(", ") + " on your remittance.";
  const detailLines = wrapToWidth(detail, 9, CONTENT_W - 20);
  const h = 40 + detailLines.length * 12;
  return {
    height: h,
    draw: function (ops, yTop) {
      const y = pdfY(yTop + h - 2);
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h - 4, fill: 0.93 });
      ops.push({ t: "rect", x: MARGIN_X, y: y, w: CONTENT_W, h: h - 4, stroke: 0, lw: 1.2 });
      ops.push({
        t: "text",
        x: MARGIN_X + 10,
        y: pdfY(yTop + 18),
        text: headline,
        size: 12,
        bold: true,
      });
      for (let i = 0; i < detailLines.length; i++) {
        ops.push({
          t: "text",
          x: MARGIN_X + 10,
          y: pdfY(yTop + 34 + i * 12),
          text: detailLines[i],
          size: 9,
        });
      }
    },
  };
}

function groupFillValues(invoices: LetterInvoice[]): LetterFillValues {
  const first = invoices[0];
  const ids: string[] = [];
  let total = 0;
  let maxDays = 0;
  let earliestDue = "";
  for (let i = 0; i < invoices.length; i++) {
    const row = invoices[i];
    if (row.invoiceId) ids.push(row.invoiceId);
    total += Number.isFinite(row.balance) ? row.balance : 0;
    maxDays = Math.max(maxDays, row.daysPastDue || 0);
    const due = String(row.dueDate || "").trim();
    if (due && (!earliestDue || due < earliestDue)) earliestDue = due;
  }
  return {
    invoiceId: ids.length <= 1 ? ids[0] || first.invoiceId || "—" : ids.join(", "),
    customerName: first.customerName || first.customerId || "Customer",
    invoiceDate: displayDate(first.invoiceDate),
    dueDate: displayDate(earliestDue || first.dueDate),
    balance: money(total),
    daysPastDue: String(Math.max(0, maxDays)),
  };
}

function groupInvoices(invoices: LetterInvoice[]): LetterInvoice[][] {
  const order: string[] = [];
  const groups: Record<string, LetterInvoice[]> = {};
  for (let i = 0; i < invoices.length; i++) {
    const row = invoices[i];
    const key = String(row.customerId || row.customerName || row.invoiceId || i).trim() || String(i);
    if (!groups[key]) {
      groups[key] = [];
      order.push(key);
    }
    groups[key].push(row);
  }
  return order.map(function (key) {
    return groups[key];
  });
}

function letterBlocks(opts: {
  type: CollectionLetterType;
  template: CollectionLetterTemplate;
  invoices: LetterInvoice[];
  asOf: string;
  promises?: Record<string, LetterPromiseNote | null | undefined> | null;
}): Block[] {
  const invoices = opts.invoices;
  const first = invoices[0];
  const values = groupFillValues(invoices);
  const template = opts.template;
  const ids: string[] = [];
  let total = 0;
  const termsSeen: Record<string, boolean> = {};
  let terms = "";
  for (let i = 0; i < invoices.length; i++) {
    if (invoices[i].invoiceId) ids.push(invoices[i].invoiceId);
    total += Number.isFinite(invoices[i].balance) ? invoices[i].balance : 0;
    const t = String(invoices[i].terms || "").trim();
    if (t && !termsSeen[t]) {
      termsSeen[t] = true;
      terms = terms ? terms + "; " + t : t;
    }
  }
  const notes = promiseNotesForInvoices(opts.promises, ids);
  const blocks: Block[] = [];
  blocks.push(paraBlock(fillLetterText(template.subject, values), 13, { bold: true, face: "serif" }));
  blocks.push(gap(10));
  blocks.push(sectionLabel("Account"));
  const left = [values.customerName];
  if (first.customerId) left.push("Customer # " + first.customerId);
  if (first.shipto) left.push(first.shipto);
  const right: string[] = [];
  if (first.branch) right.push("Branch " + first.branch);
  if (first.salesman) right.push("Sales " + first.salesman);
  if (terms) right.push("Terms " + terms);
  right.push("As of " + displayDate(opts.asOf));
  blocks.push(twoCol(left, right));
  blocks.push(gap(10));
  if (template.greeting) {
    blocks.push(paraBlock(template.greeting, 11, { face: "serif" }));
    blocks.push(gap(8));
  }
  for (let i = 0; i < template.paragraphs.length; i++) {
    blocks.push(paraBlock(fillLetterText(template.paragraphs[i], values), 11, { face: "serif" }));
    blocks.push(gap(8));
  }
  blocks.push(sectionLabel("Open invoices"));
  blocks.push(tableHeaderBlock());
  for (let i = 0; i < invoices.length; i++) {
    blocks.push(tableRowBlock(invoices[i], i % 2 === 1));
  }
  blocks.push(tableTotalsBlock(invoices.length, total, terms));
  if (!first.found) {
    blocks.push(gap(8));
    blocks.push(
      paraBlock("Open AR row was not found for this invoice id. The letter still prints for the selection.", 9, {
        gray: 0.2,
      })
    );
  }
  blocks.push(gap(10));
  blocks.push(duePromiseBlock(invoices, notes));
  blocks.push(gap(10));
  blocks.push(ctaBlock(opts.type, total, ids.length ? ids : ["—"]));
  blocks.push(gap(14));
  const closing = String(template.closing || "").split("\n");
  for (let i = 0; i < closing.length; i++) {
    const line = closing[i].trim();
    if (!line) {
      blocks.push(gap(6));
      continue;
    }
    blocks.push(paraBlock(line, i === 0 ? 11 : 10, { bold: i === 1, face: "serif" }));
  }
  return blocks;
}

function paginateBlocks(
  blocks: Block[],
  firstReserve: number,
  laterReserve: number
): { blocks: Block[]; reserve: number }[] {
  const pages: { blocks: Block[]; reserve: number }[] = [];
  let current: Block[] = [];
  let reserve = firstReserve;
  let used = 0;
  const max = PAGE_H - MARGIN_TOP - reserve - MARGIN_BOTTOM - FOOTER_H;

  function flush() {
    if (!current.length) return;
    pages.push({ blocks: current, reserve: reserve });
    current = [];
    reserve = laterReserve;
    used = 0;
  }

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const limit = PAGE_H - MARGIN_TOP - reserve - MARGIN_BOTTOM - FOOTER_H;
    if (current.length && used + block.height > limit) {
      flush();
    }
    if (!current.length) {
      reserve = pages.length ? laterReserve : firstReserve;
    }
    current.push(block);
    used += block.height;
    if (used > max && current.length === 1 && block.height > max) {
      flush();
    }
  }
  flush();
  return pages.length ? pages : [{ blocks: [gap(12)], reserve: firstReserve }];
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
    "trailer\n<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    size +
    "\n%%EOF\n";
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
  const font4 = 6 + pageCount * 2;
  const firstImageId = 7 + pageCount * 2;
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
        " 0 R /F4 " +
        font4 +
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
  objects.push({ text: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>" });
  objects.push({ text: "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>" });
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
  /** Optional PTP notes keyed by invoice id. Missing notes still print due context. */
  promises?: Record<string, LetterPromiseNote | null | undefined> | null;
}): Buffer {
  const asOf = String(opts.asOf || new Date().toISOString().slice(0, 10));
  const tenantName = String(opts.tenantName || "").trim();
  const senderName = String(opts.senderName || "").trim();
  const sender = letterSenderName(senderName, tenantName);
  const invoices = Array.isArray(opts.invoices) && opts.invoices.length ? opts.invoices : [];
  const logos = opts.logos || {};
  const letterhead = usableLogo(opts.letterhead);
  const template = opts.template || printPackTemplate(opts.type, null);
  const sourceLabel = template.source === "missing-master" ? "master text missing" : "Letter Type Master";
  const groups = invoices.length ? groupInvoices(invoices) : [];
  const built: { content: string; letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null }[] = [];

  function pageContent(
    blocks: Block[],
    reserve: number,
    pageOpts: {
      continued?: boolean;
      customerLogo?: LetterPdfLogo | null;
      page: number;
      of: number;
    }
  ) {
    const ops: DrawOp[] = [];
    drawHeader(ops, {
      sender: sender,
      tenantName: tenantName,
      typeName: opts.type.name,
      asOf: asOf,
      continued: pageOpts.continued,
      letterhead: letterhead,
      customerLogo: pageOpts.customerLogo,
    });
    let y = MARGIN_TOP + reserve + 12;
    for (let i = 0; i < blocks.length; i++) {
      blocks[i].draw(ops, y);
      y += blocks[i].height;
    }
    drawFooter(ops, {
      page: pageOpts.page,
      of: pageOpts.of,
      typeName: opts.type.name,
      sourceLabel: sourceLabel,
      asOf: asOf,
    });
    return emitOps(ops);
  }

  if (!groups.length) {
    const reserve = headerHeight(letterhead, null);
    built.push({
      content: pageContent(
        [paraBlock("No invoices were selected.", 11, { face: "serif" })],
        reserve,
        { page: 1, of: 1, customerLogo: null }
      ),
      letterhead: letterhead,
      customerLogo: null,
    });
    return assemblePdf(built);
  }

  type LetterPage = {
    blocks: Block[];
    reserve: number;
    continued: boolean;
    customerLogo: LetterPdfLogo | null;
  };
  const letterPages: LetterPage[] = [];
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    const customerId = String(group[0].customerId || "").trim();
    const customerLogo = customerId ? usableLogo(logos[customerId]) : null;
    const reserve = headerHeight(letterhead, customerLogo);
    const later = headerHeight(letterhead, customerLogo);
    const pages = paginateBlocks(
      letterBlocks({
        type: opts.type,
        template: template,
        invoices: group,
        asOf: asOf,
        promises: opts.promises,
      }),
      reserve,
      later
    );
    for (let p = 0; p < pages.length; p++) {
      letterPages.push({
        blocks: pages[p].blocks,
        reserve: pages[p].reserve,
        continued: p > 0,
        customerLogo: customerLogo,
      });
    }
  }

  const totalPages = letterPages.length;
  for (let i = 0; i < letterPages.length; i++) {
    const page = letterPages[i];
    built.push({
      content: pageContent(page.blocks, page.reserve, {
        continued: page.continued,
        customerLogo: page.customerLogo,
        page: i + 1,
        of: totalPages,
      }),
      letterhead: letterhead,
      customerLogo: page.customerLogo,
    });
  }
  return assemblePdf(built);
}
