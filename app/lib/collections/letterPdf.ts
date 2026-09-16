import {
  fillLetterText,
  printPackTemplate,
  type CollectionLetterTemplate,
  type CollectionLetterType,
} from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;

type PdfLine = { text: string; size: number; bold?: boolean; gap?: number };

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

function wrapLine(text: string, maxChars: number) {
  const raw = toWinAnsi(String(text || "")).replace(/\s+/g, " ").trim();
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

function money(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function displayDate(value: string | null) {
  const raw = String(value || "").trim();
  return raw || "—";
}

function para(text: string, size: number, bold?: boolean): PdfLine[] {
  const wrapped = wrapLine(text, size >= 14 ? 62 : size >= 12 ? 72 : 86);
  return wrapped.map(function (line) {
    return { text: line, size: size, bold: !!bold, gap: size + 4 };
  });
}

function heading(text: string): PdfLine[] {
  return [{ text: toWinAnsi(text).toUpperCase(), size: 9, bold: true, gap: 12 }];
}

function invoiceLines(opts: {
  type: CollectionLetterType;
  template?: CollectionLetterTemplate;
  invoice: LetterInvoice;
  asOf: string;
  tenantName: string;
}): PdfLine[] {
  const template = opts.template || printPackTemplate(opts.type, null);
  const invoice = opts.invoice;
  const values = {
    invoiceId: invoice.invoiceId || "—",
    customerName: invoice.customerName || invoice.customerId || "Customer",
    invoiceDate: displayDate(invoice.invoiceDate),
    dueDate: displayDate(invoice.dueDate),
    balance: money(invoice.balance),
    daysPastDue: String(Math.max(0, invoice.daysPastDue || 0)),
  };
  const out: PdfLine[] = [];
  out.push({ text: "MCubed Collections", size: 18, bold: true, gap: 16 });
  if (opts.tenantName) out.push({ text: opts.tenantName, size: 11, gap: 12 });
  out.push({ text: fillLetterText(template.subject, values), size: 12, bold: true, gap: 14 });
  out.push({ text: "Date: " + opts.asOf, size: 10, gap: 16 });

  out.push(...heading("Customer"));
  out.push(...para(values.customerName, 11, true));
  if (invoice.customerId) out.push(...para("Customer # " + invoice.customerId, 10));
  if (invoice.shipto) out.push(...para(invoice.shipto, 10));
  const loc: string[] = [];
  if (invoice.branch) loc.push("Branch " + invoice.branch);
  if (invoice.salesman) loc.push("Sales " + invoice.salesman);
  if (loc.length) out.push(...para(loc.join("  ·  "), 9));
  out.push({ text: "", size: 8, gap: 10 });

  out.push(...heading(opts.type.name));
  out.push(...para(template.greeting, 11));
  out.push({ text: "", size: 8, gap: 8 });
  for (let i = 0; i < template.paragraphs.length; i++) {
    out.push(...para(fillLetterText(template.paragraphs[i], values), 11));
    out.push({ text: "", size: 8, gap: 8 });
  }

  out.push(...heading("Invoice"));
  out.push(
    ...para(
      "Invoice " +
        values.invoiceId +
        "    Date " +
        values.invoiceDate +
        "    Due " +
        values.dueDate +
        "    Balance " +
        values.balance,
      10,
      true
    )
  );
  if (invoice.terms) out.push(...para("Terms: " + invoice.terms, 10));
  if (!invoice.found) {
    out.push(...para("Open AR row was not found for this invoice id. The letter still prints for the selection.", 9));
  }

  out.push({ text: "", size: 8, gap: 12 });
  const closing = template.closing.split("\n");
  for (let i = 0; i < closing.length; i++) {
    out.push(...para(closing[i], i === 0 ? 11 : 10, i === 1));
  }
  out.push({ text: "", size: 8, gap: 14 });
  const sourceLabel = template.source === "missing-master" ? "master text missing" : "Letter Type Master";
  out.push({
    text: "Print pack  ·  " + opts.type.name + "  ·  " + sourceLabel + "  ·  not emailed  ·  " + opts.asOf,
    size: 8,
    gap: 10,
  });
  return out;
}

function paginate(lines: PdfLine[]): PdfLine[][] {
  const pages: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let y = PAGE_H - MARGIN;
  const minY = MARGIN + 28;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const gap = line.gap || line.size + 3;
    if (current.length && y - gap < minY) {
      pages.push(current);
      current = [];
      y = PAGE_H - MARGIN;
    }
    current.push(line);
    y -= gap;
  }
  if (current.length) pages.push(current);
  return pages.length ? pages : [[{ text: "", size: 10, gap: 12 }]];
}

function pageStream(lines: PdfLine[]) {
  const ops: string[] = [];
  let y = PAGE_H - MARGIN;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const gap = line.gap || line.size + 3;
    y -= gap;
    ops.push("BT");
    ops.push("/" + (line.bold ? "F2" : "F1") + " " + line.size + " Tf");
    ops.push("1 0 0 1 " + MARGIN + " " + y + " Tm");
    ops.push("(" + pdfEscape(line.text) + ") Tj");
    ops.push("ET");
  }
  return ops.join("\n");
}

function assemblePdf(pageContents: string[]): Buffer {
  const pageCount = pageContents.length || 1;
  const font1 = 3 + pageCount * 2;
  const font2 = 4 + pageCount * 2;
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const kidRefs: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    kidRefs.push(3 + i * 2 + " 0 R");
  }
  objects.push("<< /Type /Pages /Kids [" + kidRefs.join(" ") + "] /Count " + pageCount + " >>");
  for (let i = 0; i < pageCount; i++) {
    const content = pageContents[i] || "";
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
}): Buffer {
  const asOf = String(opts.asOf || new Date().toISOString().slice(0, 10));
  const tenantName = String(opts.tenantName || "").trim();
  const invoices = Array.isArray(opts.invoices) && opts.invoices.length ? opts.invoices : [];
  const pages: PdfLine[][] = [];
  if (!invoices.length) {
    pages.push(
      paginate([
        { text: "MCubed Collections", size: 18, bold: true, gap: 16 },
        { text: "No invoices were selected.", size: 11, gap: 14 },
      ])[0]
    );
  } else {
    for (let i = 0; i < invoices.length; i++) {
      const groups = paginate(
        invoiceLines({
          type: opts.type,
          template: opts.template,
          invoice: invoices[i],
          asOf: asOf,
          tenantName: tenantName,
        })
      );
      for (let p = 0; p < groups.length; p++) pages.push(groups[p]);
    }
  }
  const streams: string[] = [];
  for (let i = 0; i < pages.length; i++) streams.push(pageStream(pages[i]));
  return assemblePdf(streams);
}
