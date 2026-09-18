import {
  fillLetterText,
  printPackTemplate,
  type CollectionLetterTemplate,
  type CollectionLetterType,
} from "./letterTypes";
import type { LetterInvoice } from "./loadLetterInvoices";
import { fitLetterLogo, type LetterPdfLogo } from "./pdfImage";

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

function letterSenderName(senderName?: string | null, tenantName?: string | null) {
  return String(senderName || "").trim() || String(tenantName || "").trim() || "MCubed Collections";
}

function invoiceLines(opts: {
  type: CollectionLetterType;
  template?: CollectionLetterTemplate;
  invoice: LetterInvoice;
  asOf: string;
  tenantName: string;
  senderName?: string | null;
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
  const sender = letterSenderName(opts.senderName, opts.tenantName);
  out.push({ text: sender, size: 18, bold: true, gap: 16 });
  if (opts.tenantName && opts.tenantName !== sender) out.push({ text: opts.tenantName, size: 11, gap: 12 });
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

function logoDest(logo?: LetterPdfLogo | null, maxW?: number, maxH?: number) {
  if (!logo || !logo.bytes || !logo.bytes.length || logo.width <= 0 || logo.height <= 0) return null;
  const dest = fitLetterLogo(logo.width, logo.height, maxW, maxH);
  if (dest.w <= 0 || dest.h <= 0) return null;
  return dest;
}

function headerReserve(letterhead?: LetterPdfLogo | null) {
  const dest = logoDest(letterhead, 168, 56);
  return dest ? dest.h + 14 : 0;
}

function paginate(lines: PdfLine[], firstPageReserve = 0): PdfLine[][] {
  const pages: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let y = PAGE_H - MARGIN - Math.max(0, firstPageReserve);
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

function drawLogo(ops: string[], name: string, dest: { w: number; h: number }, x: number, y: number) {
  ops.push("q");
  ops.push(dest.w + " 0 0 " + dest.h + " " + x + " " + y + " cm");
  ops.push("/" + name + " Do");
  ops.push("Q");
}

function pageStream(
  lines: PdfLine[],
  opts?: { letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null; topReserve?: number }
) {
  const ops: string[] = [];
  const letterhead = opts && opts.letterhead;
  const customerLogo = opts && opts.customerLogo;
  const letterheadDest = logoDest(letterhead, 168, 56);
  if (letterheadDest) {
    drawLogo(ops, "ImL", letterheadDest, MARGIN, PAGE_H - MARGIN - letterheadDest.h);
  }
  const customerDest = logoDest(customerLogo);
  if (customerDest) {
    drawLogo(ops, "ImC", customerDest, PAGE_W - MARGIN - customerDest.w, PAGE_H - MARGIN - customerDest.h);
  }
  let y = PAGE_H - MARGIN - Math.max(0, (opts && opts.topReserve) || 0);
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

function usableLogo(logo?: LetterPdfLogo | null): LetterPdfLogo | null {
  if (!logo || !logo.bytes || !logo.bytes.length || logo.width <= 0 || logo.height <= 0) return null;
  return logo;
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
  const firstImageId = 5 + pageCount * 2;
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
  const senderName = String(opts.senderName || "").trim();
  const invoices = Array.isArray(opts.invoices) && opts.invoices.length ? opts.invoices : [];
  const logos = opts.logos || {};
  const letterhead = usableLogo(opts.letterhead);
  const topReserve = headerReserve(letterhead);
  const pages: {
    lines: PdfLine[];
    letterhead?: LetterPdfLogo | null;
    customerLogo?: LetterPdfLogo | null;
    topReserve?: number;
  }[] = [];
  if (!invoices.length) {
    pages.push({
      lines: paginate(
        [
          { text: letterSenderName(senderName, tenantName), size: 18, bold: true, gap: 16 },
          { text: "No invoices were selected.", size: 11, gap: 14 },
        ],
        topReserve
      )[0],
      letterhead: letterhead,
      topReserve: topReserve,
    });
  } else {
    for (let i = 0; i < invoices.length; i++) {
      const invoice = invoices[i];
      const groups = paginate(
        invoiceLines({
          type: opts.type,
          template: opts.template,
          invoice: invoice,
          asOf: asOf,
          tenantName: tenantName,
          senderName: senderName,
        }),
        topReserve
      );
      const customerId = String(invoice.customerId || "").trim();
      const customerLogo = customerId ? usableLogo(logos[customerId]) : null;
      for (let p = 0; p < groups.length; p++) {
        pages.push({
          lines: groups[p],
          letterhead: p === 0 ? letterhead : null,
          customerLogo: p === 0 ? customerLogo : null,
          topReserve: p === 0 ? topReserve : 0,
        });
      }
    }
  }
  const built: { content: string; letterhead?: LetterPdfLogo | null; customerLogo?: LetterPdfLogo | null }[] = [];
  for (let i = 0; i < pages.length; i++) {
    built.push({
      content: pageStream(pages[i].lines, {
        letterhead: pages[i].letterhead,
        customerLogo: pages[i].customerLogo,
        topReserve: pages[i].topReserve,
      }),
      letterhead: pages[i].letterhead,
      customerLogo: pages[i].customerLogo,
    });
  }
  return assemblePdf(built);
}
