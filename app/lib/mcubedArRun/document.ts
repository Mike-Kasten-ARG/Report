import {
  MCUBED_AR_CONTACT,
  MCUBED_AR_ISSUER,
  MCUBED_AR_TERMS,
  type InvoiceDoc,
} from "./types";

function invoiceNumber(invoice: InvoiceDoc) {
  return invoice.mcbiNumber || invoice.displayNumber || invoice.id;
}

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN_X = 54;
const MARGIN_TOP = 56;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

type TextAlign = "left" | "right";
type DrawOp =
  | { t: "text"; x: number; y: number; text: string; size: number; bold?: boolean; gray?: number; align?: TextAlign }
  | { t: "rule"; x: number; y: number; w: number; lw?: number; gray?: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; fill?: number; stroke?: number; lw?: number };

function toWinAnsi(value: string) {
  return String(value == null ? "" : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function pdfEscape(value: string) {
  return toWinAnsi(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function textWidth(value: string, size: number, bold?: boolean) {
  return toWinAnsi(value).length * size * (bold ? 0.58 : 0.5);
}

function pdfY(fromTop: number) {
  return PAGE_H - fromTop;
}

function emitOps(ops: DrawOp[]) {
  const out: string[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.t === "rule") {
      out.push((op.gray == null ? 0 : op.gray) + " G");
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
    let x = op.x;
    const width = textWidth(op.text, op.size, op.bold);
    if (op.align === "right") x = op.x - width;
    out.push("BT");
    out.push("/" + (op.bold ? "F2" : "F1") + " " + op.size + " Tf");
    out.push((op.gray == null ? 0 : op.gray) + " g");
    out.push("1 0 0 1 " + x + " " + op.y + " Tm");
    out.push("(" + pdfEscape(op.text) + ") Tj");
    out.push("ET");
  }
  return out.join("\n");
}

type PdfObject = { text: string };

function assemblePdf(content: string): Buffer {
  const objects: PdfObject[] = [
    { text: "<< /Type /Catalog /Pages 2 0 R >>" },
    { text: "<< /Type /Pages /Kids [3 0 R] /Count 1 >>" },
    {
      text:
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        PAGE_W +
        " " +
        PAGE_H +
        "] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    },
    { text: "<< /Length " + Buffer.byteLength(content, "utf8") + " >>\nstream\n" + content + "\nendstream" },
    { text: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" },
    { text: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>" },
  ];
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
    push(Buffer.from(String(i + 1) + " 0 obj\n" + objects[i].text + "\nendobj\n", "utf8"));
  }
  let xref = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  xref += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + size + "\n%%EOF\n";
  push(Buffer.from(xref, "utf8"));
  return Buffer.concat(parts);
}

/** Integer cents → display dollars. No float division. */
export function formatArAmountCents(cents: number) {
  const n = Math.trunc(Number.isFinite(Number(cents)) ? Number(cents) : 0);
  const neg = n < 0;
  const abs = n < 0 ? -n : n;
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + "$" + grouped + "." + String(remainder).padStart(2, "0");
}

export function invoiceEmailSubject(invoice: InvoiceDoc) {
  return "Invoice " + invoiceNumber(invoice) + " from M Cubed Business Insights";
}

export function invoicePdfFilename(invoice: InvoiceDoc) {
  return "Invoice-" + invoiceNumber(invoice) + ".pdf";
}

export function servicePeriodLabel(invoice: InvoiceDoc) {
  return (invoice.periodStart || invoice.invoiceDate) + " – " + (invoice.periodEnd || invoice.invoiceDate);
}

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildInvoiceEmailHtml(invoice: InvoiceDoc) {
  const amount = formatArAmountCents(invoice.amountCents);
  const period = servicePeriodLabel(invoice);
  return (
    "<!doctype html><html><body style=\"margin:0;background:#f4f1ea;color:#1b1b1b;font-family:Georgia,Times,serif;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#f4f1ea;\">" +
    "<tr><td style=\"padding:28px 16px;\">" +
    "<table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d7d1c4;\">" +
    "<tr><td style=\"padding:28px 32px 12px 32px;\">" +
    "<div style=\"font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6b6256;\">Invoice</div>" +
    "<div style=\"padding-top:8px;font-size:22px;font-weight:700;color:#1b1b1b;\">" +
    esc(MCUBED_AR_ISSUER) +
    "</div>" +
    "<div style=\"padding-top:6px;font-size:13px;color:#5c564c;\">" +
    esc(invoiceNumber(invoice)) +
    " · " +
    esc(invoice.invoiceDate) +
    "</div>" +
    "</td></tr>" +
    "<tr><td style=\"padding:8px 32px 0 32px;\"><div style=\"border-top:2px solid #1b1b1b;\"></div></td></tr>" +
    "<tr><td style=\"padding:20px 32px 8px 32px;font-size:12px;color:#6b6256;text-transform:uppercase;letter-spacing:0.08em;\">Bill to</td></tr>" +
    "<tr><td style=\"padding:0 32px;font-size:16px;font-weight:700;\">" +
    esc(invoice.customerName) +
    "</td></tr>" +
    "<tr><td style=\"padding:20px 32px 0 32px;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"font-size:14px;color:#1b1b1b;\">" +
    "<tr><td style=\"padding:6px 0;color:#6b6256;\">Service period</td><td style=\"padding:6px 0;text-align:right;\">" +
    esc(period) +
    "</td></tr>" +
    "<tr><td style=\"padding:6px 0;color:#6b6256;\">Terms</td><td style=\"padding:6px 0;text-align:right;\">" +
    esc(MCUBED_AR_TERMS) +
    "</td></tr>" +
    "<tr><td style=\"padding:6px 0;color:#6b6256;\">Amount</td><td style=\"padding:6px 0;text-align:right;font-size:20px;font-weight:700;\">" +
    esc(amount) +
    "</td></tr>" +
    "</table></td></tr>" +
    "<tr><td style=\"padding:24px 32px 32px 32px;font-size:13px;color:#5c564c;\">" +
    "Questions: <a href=\"mailto:" +
    esc(MCUBED_AR_CONTACT) +
    "\" style=\"color:#1b1b1b;\">" +
    esc(MCUBED_AR_CONTACT) +
    "</a>. The invoice PDF is attached." +
    "</td></tr>" +
    "</table></td></tr></table></body></html>"
  );
}

export function buildInvoiceEmailText(invoice: InvoiceDoc) {
  return (
    MCUBED_AR_ISSUER +
    "\nInvoice " +
    invoiceNumber(invoice) +
    "\nInvoice date: " +
    invoice.invoiceDate +
    "\nBill to: " +
    invoice.customerName +
    "\nService period: " +
    servicePeriodLabel(invoice) +
    "\nAmount: " +
    formatArAmountCents(invoice.amountCents) +
    "\nTerms: " +
    MCUBED_AR_TERMS +
    "\nContact: " +
    MCUBED_AR_CONTACT +
    "\n"
  );
}

export function buildInvoicePdf(invoice: InvoiceDoc): Buffer {
  const amount = formatArAmountCents(invoice.amountCents);
  const period = servicePeriodLabel(invoice);
  const invoiceDate = invoice.invoiceDate;
  const ops: DrawOp[] = [];
  let y = MARGIN_TOP;
  ops.push({ t: "text", x: MARGIN_X, y: pdfY(y + 16), text: MCUBED_AR_ISSUER, size: 16, bold: true });
  y += 22;
  ops.push({ t: "text", x: MARGIN_X, y: pdfY(y + 10), text: "INVOICE", size: 9, bold: true, gray: 0.25 });
  ops.push({
    t: "text",
    x: PAGE_W - MARGIN_X,
    y: pdfY(y + 10),
    text: invoiceNumber(invoice),
    size: 12,
    bold: true,
    align: "right",
  });
  y += 18;
  ops.push({ t: "rule", x: MARGIN_X, y: pdfY(y), w: CONTENT_W, lw: 1.4, gray: 0 });
  y += 22;
  ops.push({ t: "text", x: MARGIN_X, y: pdfY(y + 10), text: "Bill to", size: 8, bold: true, gray: 0.3 });
  y += 16;
  ops.push({ t: "text", x: MARGIN_X, y: pdfY(y + 12), text: invoice.customerName, size: 13, bold: true });
  y += 28;
  const rows = [
    ["Invoice number", invoiceNumber(invoice)],
    ["Invoice date", invoiceDate],
    ["Service period", period],
    ["Amount", amount],
    ["Terms", MCUBED_AR_TERMS],
    ["Contact", MCUBED_AR_CONTACT],
  ];
  for (let i = 0; i < rows.length; i++) {
    const stripe = i % 2 === 0;
    if (stripe) {
      ops.push({ t: "rect", x: MARGIN_X, y: pdfY(y + 18), w: CONTENT_W, h: 18, fill: 0.95 });
    }
    ops.push({ t: "text", x: MARGIN_X + 8, y: pdfY(y + 13), text: rows[i][0], size: 9, gray: 0.28 });
    ops.push({
      t: "text",
      x: PAGE_W - MARGIN_X - 8,
      y: pdfY(y + 13),
      text: rows[i][1],
      size: 10,
      bold: true,
      align: "right",
    });
    y += 20;
  }
  y += 18;
  ops.push({
    t: "text",
    x: MARGIN_X,
    y: pdfY(y + 10),
    text: "Please remit " + amount + " " + MCUBED_AR_TERMS.toLowerCase() + ".",
    size: 11,
  });
  y += 28;
  ops.push({
    t: "text",
    x: MARGIN_X,
    y: pdfY(y + 10),
    text: MCUBED_AR_CONTACT,
    size: 10,
    gray: 0.2,
  });
  return assemblePdf(emitOps(ops));
}
