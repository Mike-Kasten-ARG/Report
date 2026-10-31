import type { BriefSection, ComposedBrief } from "../briefing/types";
import { formatAsOf, formatDate, formatMoneyCompact } from "../format/display";

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 48;
const MAX_CHARS = 92;

function toWinAnsi(value: string) {
  return String(value == null ? "" : value)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u00B7/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u00D7/g, "x")
    .replace(/\u2615/g, "")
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

type PdfLine = { text: string; size: number; bold?: boolean; gap?: number };

function heading(text: string): PdfLine[] {
  return [{ text: text.toUpperCase(), size: 9, bold: true, gap: 10 }];
}

function para(text: string, size: number, bold?: boolean): PdfLine[] {
  const wrapped = wrapLine(text, size >= 14 ? 68 : size >= 12 ? 78 : MAX_CHARS);
  return wrapped.map((line) => ({ text: line, size: size, bold: !!bold, gap: size + 3 }));
}

function buildLines(composed: ComposedBrief): PdfLine[] {
  const exec = composed.exec || null;
  const mike = (exec && exec.mikeBrief) || {};
  const health = mike.health || (exec && exec.health) || "";
  const grade = exec && exec.gradeLetter ? String(exec.gradeLetter) : "";
  const score = exec && exec.gradeScore != null ? Number(exec.gradeScore).toFixed(1) : "";
  const headline = mike.headline || (exec && exec.mikeSays) || "Mike is still looking at the books.";
  const drivers = Array.isArray(mike.drivers) ? mike.drivers : [];
  const actions = Array.isArray(mike.actions) ? mike.actions : [];
  const exceptions = (exec && Array.isArray(exec.exceptions) && exec.exceptions) || [];
  const kpis = [
    kpiLine("YTD sales", money(Number(exec && exec.ytd) || 0) + " (" + pct(exec && exec.ytdVsLytdPct) + " vs LYTD)"),
    kpiLine(
      "Sales grade",
      (grade || "—") + (score ? " · " + score : "") + " · " + pts(exec && exec.momDelta) + " MoM"
    ),
    kpiLine(
      "AR",
      ledgerMoney(exec && exec.ar) + (exec && exec.arOverdue == null ? "" : " (" + ledgerMoney(exec && exec.arOverdue) + " overdue)")
    ),
    kpiLine("Working capital", ledgerMoney(exec && exec.workingCapital)),
    kpiLine(
      "Fill rate",
      exec && exec.fillRate != null && Number.isFinite(Number(exec.fillRate))
        ? (Number(exec.fillRate) * 100).toFixed(1) + "%"
        : "n/a"
    ),
    kpiLine(
      "Shorts",
      money(Number(exec && exec.shortValue) || 0) +
        " · " +
        String(Math.round(Number(exec && exec.atRiskSkus) || 0)) +
        " SKUs"
    ),
  ];

  const out: PdfLine[] = [];
  out.push({ text: "Morning Brief", size: 18, bold: true, gap: 20 });
  out.push({ text: formatAsOf(composed.asOf), size: 12, bold: true, gap: 16 });
  const chips: string[] = [];
  if (health) chips.push("Health: " + health);
  if (grade) chips.push("Sales " + grade + (score ? " · " + score : ""));
  if (chips.length) out.push({ text: chips.join("    "), size: 11, bold: true, gap: 16 });

  out.push(...heading("Mike Says"));
  out.push(...para(headline, 11));
  if (drivers.length) {
    out.push({ text: "What's driving it", size: 9, bold: true, gap: 12 });
    for (let i = 0; i < Math.min(4, drivers.length); i++) {
      out.push(...para("- " + String(drivers[i]), 10));
    }
  }
  if (actions.length) {
    out.push({ text: "Do this morning", size: 9, bold: true, gap: 12 });
    for (let i = 0; i < Math.min(4, actions.length); i++) {
      const action = actions[i];
      const label = typeof action === "string" ? action : action && action.label;
      out.push(...para(String(i + 1) + ") " + String(label || ""), 10));
    }
  }

  out.push({ text: "", size: 8, gap: 8 });
  out.push(...heading("Position"));
  for (let i = 0; i < kpis.length; i++) {
    out.push({ text: kpis[i].label + ":  " + kpis[i].value, size: 10, gap: 13 });
  }

  out.push({ text: "", size: 8, gap: 8 });
  out.push(...heading("Needs attention"));
  if (!exceptions.length) {
    out.push(...para(composed.execError || "Nothing flashing on the exception list.", 10));
  } else {
    const topN = Math.min(5, exceptions.length);
    for (let i = 0; i < topN; i++) {
      const row = exceptions[i];
      const sev = row.severityLabel ? "[" + String(row.severityLabel) + "] " : "";
      const title = sev + String(row.title || "");
      const extra = row.metric || row.detail || "";
      out.push(...para(title + (extra ? " — " + extra : ""), 10, true));
      if (row.why) out.push(...para(String(row.why), 9));
    }
  }

  const predictionGroups = (exec && Array.isArray(exec.predictionGroups) && exec.predictionGroups) || [];
  if (predictionGroups.length) {
    out.push({ text: "", size: 8, gap: 8 });
    out.push(...heading("Forecasts — not facts"));
    if (exec && exec.predictDisclaimer) out.push(...para(String(exec.predictDisclaimer), 9));
    const max = Math.min(8, predictionGroups.length);
    for (let i = 0; i < max; i++) {
      const group = predictionGroups[i];
      const item = group.items && group.items[0];
      if (group.skipped) {
        out.push(...para(String(group.typeLabel) + " — skipped: " + String(group.skipReason || "unavailable"), 10));
      } else if (!item) {
        out.push(...para(String(group.typeLabel) + " — no forecast signal", 10));
      } else {
        out.push(
          ...para(
            "PREDICTION · " +
              String(group.typeLabel) +
              " · " +
              String(item.confidence || "") +
              " — " +
              String(item.forecast || ""),
            10,
            true
          )
        );
        if (item.action) out.push(...para(String(item.action), 9));
      }
    }
  }

  const sections = composed.sections || [];
  if (sections.length) {
    out.push({ text: "", size: 8, gap: 8 });
    out.push(...heading("Scorecards"));
    for (let i = 0; i < Math.min(3, sections.length); i++) {
      const section: BriefSection = sections[i];
      const bits = [section.title];
      if (section.grade) bits.push(section.grade);
      if (section.score != null && Number.isFinite(Number(section.score))) {
        bits.push(Number(section.score).toFixed(1));
      }
      out.push(...para(bits.join(" · "), 11, true));
      if (section.summary) out.push(...para(section.summary, 9));
      for (let b = 0; b < Math.min(2, section.bullets.length); b++) {
        out.push(...para("- " + section.bullets[b], 9));
      }
    }
  }

  out.push({ text: "", size: 8, gap: 10 });
  out.push({ text: "Ask Mike BI  ·  tenant-scoped Morning Brief  ·  " + formatDate(composed.asOf, ""), size: 8, gap: 10 });
  return out;
}

function kpiLine(label: string, value: string) {
  return { label: label, value: value };
}

function money(value: number) {
  return formatMoneyCompact(value, "$0");
}

function ledgerMoney(value: unknown) {
  if (value == null || value === "") return "Unavailable";
  const n = Number(value);
  if (!Number.isFinite(n)) return "Unavailable";
  return money(n);
}

function pct(value: unknown) {
  if (value == null || !Number.isFinite(Number(value))) return "n/a";
  const n = Math.round(Number(value) * 1000) / 10;
  const sign = n > 0 ? "+" : "";
  return sign + n.toFixed(1) + "%";
}

function pts(value: unknown) {
  if (value == null || !Number.isFinite(Number(value))) return "n/a";
  const n = Number(value);
  const sign = n > 0 ? "+" : "";
  return sign + n.toFixed(1) + " pts";
}

function pageStream(lines: PdfLine[]) {
  const ops: string[] = [];
  let y = PAGE_H - MARGIN;
  const minY = MARGIN + 24;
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

export function buildBriefPdf(composed: ComposedBrief): Buffer {
  const content = pageStream(buildLines(composed));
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
