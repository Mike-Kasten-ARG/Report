import { formatDays, formatMoneyCompact, formatPct } from "../format/display";

export function isAskFillBackorderQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q) return false;
  return /\bfill\s*rate\b/.test(q) && /\bback[\s-]*orders?\b/.test(q);
}

function finite(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readOpsFigures(payloads: unknown[]) {
  let fillSeen = false;
  let fill: number | null = null;
  let backorderRate: number | null = null;
  let boSeen = false;
  let openAmt: number | null = null;
  let lines: number | null = null;
  let age: number | null = null;
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || typeof row !== "object") continue;
    const data = row as Record<string, unknown>;
    const kpis = data.kpis && typeof data.kpis === "object" ? (data.kpis as Record<string, unknown>) : null;
    if (kpis && ("fillRate" in kpis || "backorderRate" in kpis)) {
      fillSeen = true;
      if (fill == null) fill = finite(kpis.fillRate);
      if (backorderRate == null) backorderRate = finite(kpis.backorderRate);
    }
    const totals = data.totals && typeof data.totals === "object" ? (data.totals as Record<string, unknown>) : null;
    if (totals && ("openAmt" in totals || "lines" in totals || "orderAge" in totals)) {
      boSeen = true;
      if (openAmt == null) openAmt = finite(totals.openAmt);
      if (lines == null) lines = finite(totals.lines);
      if (age == null) age = finite(totals.orderAge);
    }
  }
  return { fillSeen, fill, backorderRate, boSeen, openAmt, lines, age };
}

/** Rates already on Operations Overview, plus open-backorder dollars when Backorders returned them. */
export function renderAskFillBackorder(payloads: unknown[]) {
  const fig = readOpsFigures(payloads);
  const parts: string[] = [];
  if (fig.fill != null) {
    parts.push("Fill rate is " + formatPct(fig.fill) + " (quantity shipped ÷ quantity ordered).");
  } else if (fig.fillSeen) {
    parts.push("Fill rate is not available — Operations Overview has no quantity ordered in this window.");
  } else {
    parts.push("Fill rate was not returned from Operations Overview.");
  }
  if (fig.backorderRate != null) {
    parts.push("Backorder rate is " + formatPct(fig.backorderRate) + " (quantity backordered ÷ quantity ordered).");
  } else if (fig.fillSeen) {
    parts.push("Backorder rate is not available from Operations Overview.");
  } else {
    parts.push("Backorder rate was not returned from Operations Overview.");
  }
  if (fig.boSeen && fig.openAmt != null) {
    const lines = fig.lines != null ? " across " + String(Math.round(fig.lines)) + " open backorder lines" : "";
    const age = fig.age != null ? ", average age " + formatDays(fig.age) : "";
    parts.push("Open backorders are " + formatMoneyCompact(fig.openAmt) + lines + age + ".");
  } else if (!fig.boSeen) {
    parts.push("Open backorder dollars and age were not returned from Backorders.");
  }
  return parts.join(" ");
}
