import type { LaidItem, LaidOutPage } from "./layout";

function toWinAnsi(value: string) {
  return String(value == null ? "" : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u00B7/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u00D7/g, "x")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function pdfEscape(value: string) {
  return toWinAnsi(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = String(hex || "").replace("#", "");
  if (raw.length !== 6) return [0.1, 0.08, 0.05];
  return [
    parseInt(raw.slice(0, 2), 16) / 255,
    parseInt(raw.slice(2, 4), 16) / 255,
    parseInt(raw.slice(4, 6), 16) / 255,
  ];
}

function colorOp(hex: string, stroke: boolean) {
  const rgb = hexToRgb(hex);
  return rgb[0].toFixed(3) + " " + rgb[1].toFixed(3) + " " + rgb[2].toFixed(3) + (stroke ? " RG" : " rg");
}

function pdfY(pageH: number, y: number, h = 0) {
  return pageH - y - h;
}

function itemStream(page: LaidOutPage) {
  const ops: string[] = [];
  const h = page.height;
  for (let i = 0; i < page.items.length; i++) {
    const item: LaidItem = page.items[i];
    if (item.kind === "rect") {
      if (item.fill) ops.push(colorOp(item.fill, false));
      if (item.stroke) ops.push(colorOp(item.stroke, true));
      const y = pdfY(h, item.y, item.h);
      ops.push(item.x.toFixed(2) + " " + y.toFixed(2) + " " + item.w.toFixed(2) + " " + item.h.toFixed(2) + " re");
      if (item.fill && item.stroke) ops.push("B");
      else if (item.fill) ops.push("f");
      else ops.push("S");
    } else if (item.kind === "line") {
      ops.push(colorOp(item.color, true));
      ops.push((item.width || 0.8).toFixed(2) + " w");
      ops.push(item.x1.toFixed(2) + " " + pdfY(h, item.y1).toFixed(2) + " m");
      ops.push(item.x2.toFixed(2) + " " + pdfY(h, item.y2).toFixed(2) + " l S");
    } else if (item.kind === "text") {
      const size = item.size || 10;
      const text = pdfEscape(item.text);
      const approx = toWinAnsi(item.text).length * size * 0.5;
      let x = item.x;
      if (item.align === "center") x = item.x + Math.max(0, (item.w - approx) / 2);
      if (item.align === "right") x = item.x + Math.max(0, item.w - approx);
      const y = pdfY(h, item.y + size * 0.8);
      ops.push("BT");
      ops.push("/" + (item.bold ? "F2" : "F1") + " " + size.toFixed(1) + " Tf");
      ops.push(colorOp(item.color, false));
      ops.push("1 0 0 1 " + x.toFixed(2) + " " + y.toFixed(2) + " Tm");
      ops.push("(" + text + ") Tj");
      ops.push("ET");
    }
  }
  return ops.join("\n");
}

export function buildReportPdf(pages: LaidOutPage[]): Buffer {
  const safePages = pages.length ? pages : [{ width: 612, height: 792, items: [], pageNumber: 1, pageCount: 1 }];
  const pageCount = safePages.length;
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
    const page = safePages[i];
    const content = itemStream(page);
    const contentId = 4 + i * 2;
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        page.width +
        " " +
        page.height +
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
