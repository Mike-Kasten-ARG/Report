import { fmtAcct } from "./glFormat";
import type { BuiltStatement } from "./glStatement";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 36;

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

type PdfLine = { text: string; size: number; bold?: boolean; gap?: number };

function money(n: number) {
  return fmtAcct(n);
}

export function buildStatementPdf(built: BuiltStatement): Buffer {
  const lines: PdfLine[] = [];
  const scopeLabel = built.scope && built.scope.label ? built.scope.label : "Consolidated company";
  lines.push({ text: built.title.toUpperCase(), size: 14, bold: true, gap: 18 });
  lines.push({
    text: built.asOf.label + "  ·  " + scopeLabel + "  ·  " + built.layoutName + "  ·  " + built.recon.label,
    size: 9,
    gap: 14,
  });
  lines.push({
    text:
      pad("Line", 42) +
      rpad("Current", 14) +
      rpad("YTD", 14) +
      rpad("Prior year", 14) +
      rpad("Variance", 14),
    size: 8,
    bold: true,
    gap: 12,
  });
  for (let i = 0; i < built.lines.length; i++) {
    const row = built.lines[i];
    if (row.kind === "spacer") continue;
    const indent = row.indent ? "  ".repeat(row.indent) : "";
    if (row.kind === "header") {
      lines.push({ text: indent + row.label.toUpperCase(), size: 8, bold: true, gap: 11 });
      continue;
    }
    const label = (indent + row.label).slice(0, 42);
    lines.push({
      text:
        pad(label, 42) +
        rpad(money(row.money.current), 14) +
        rpad(money(row.money.ytd), 14) +
        rpad(money(row.money.priorYear), 14) +
        rpad(money(row.money.variance), 14),
      size: 8,
      bold: row.kind === "total" || row.kind === "subtotal",
      gap: 11,
    });
  }
  lines.push({ text: "", size: 8, gap: 14 });
  lines.push({ text: built.recon.note, size: 8, gap: 10 });
  lines.push({ text: "Ask Mike BI  ·  " + scopeLabel, size: 8, gap: 10 });

  const content = pageStream(lines);
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objects.push(
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
      PAGE_W +
      " " +
      PAGE_H +
      "] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>"
  );
  objects.push("<< /Length " + Buffer.byteLength(content, "utf8") + " >>\nstream\n" + content + "\nendstream");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>");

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

function pad(text: string, width: number) {
  const t = toWinAnsi(text);
  if (t.length >= width) return t.slice(0, width);
  return t + " ".repeat(width - t.length);
}

function rpad(text: string, width: number) {
  const t = toWinAnsi(text);
  if (t.length >= width) return t.slice(0, width);
  return " ".repeat(width - t.length) + t;
}

function pageStream(lines: PdfLine[]) {
  const ops: string[] = [];
  let y = PAGE_H - MARGIN;
  const minY = MARGIN + 20;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const gap = line.gap || line.size + 3;
    if (y - gap < minY) break;
    y -= gap;
    const font = line.bold ? "F2" : "F1";
    ops.push("BT");
    ops.push("/" + font + " " + line.size + " Tf");
    ops.push("1 0 0 1 " + MARGIN + " " + y + " Tm");
    ops.push("(" + pdfEscape(line.text) + ") Tj");
    ops.push("ET");
  }
  return ops.join("\n");
}
