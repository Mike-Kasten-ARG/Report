// TODO(PR A): replace with app/lib/mcubedAr/...
import { formatMcbiNumber, type ArCycle, type ArPeriod, type ArTemplate, type ArTx } from "./types";

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function ymd(year: number, month: number, day: number) {
  const max = lastDayOfMonth(year, month);
  const d = Math.min(Math.max(1, day), max);
  return year + "-" + pad2(month) + "-" + pad2(d);
}

function parseIso(iso: string) {
  const text = String(iso || "").trim();
  const y = parseInt(text.slice(0, 4), 10);
  const m = parseInt(text.slice(5, 7), 10);
  const d = parseInt(text.slice(8, 10), 10);
  return { y: y, m: m, d: d };
}

function addMonths(iso: string, months: number, anchorDay: number) {
  const p = parseIso(iso);
  const index = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return ymd(y, m, anchorDay);
}

function addDays(iso: string, days: number) {
  const p = parseIso(iso);
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function cycleMonths(cycle: ArCycle) {
  return cycle === "quarterly" ? 3 : 1;
}

function addCycle(iso: string, cycle: ArCycle, anchorDay: number) {
  return addMonths(iso, cycleMonths(cycle), anchorDay);
}

function firstPeriodStart(template: Pick<ArTemplate, "start_date" | "anchor_day" | "cycle">) {
  const start = String(template.start_date || "").trim();
  const p = parseIso(start);
  const anchor = Number(template.anchor_day);
  const day = Number.isFinite(anchor) && anchor > 0 ? anchor : p.d;
  const candidate = ymd(p.y, p.m, day);
  if (candidate >= start) return candidate;
  return addCycle(candidate, template.cycle, day);
}

/** Due periods through YYYY-MM-DD. Day = min(anchor_day, last day of month). */
export function periodDates(
  template: Pick<ArTemplate, "start_date" | "anchor_day" | "cycle">,
  through: string
): ArPeriod[] {
  const until = String(through || "").trim();
  if (!template || !template.start_date || !until) return [];
  const anchor = Number(template.anchor_day);
  const startDay = parseIso(template.start_date).d;
  const day = Number.isFinite(anchor) && anchor > 0 ? anchor : startDay;
  const out: ArPeriod[] = [];
  let start = firstPeriodStart({
    start_date: template.start_date,
    anchor_day: day,
    cycle: template.cycle === "quarterly" ? "quarterly" : "monthly",
  });
  while (start && start <= until) {
    const next = addCycle(start, template.cycle === "quarterly" ? "quarterly" : "monthly", day);
    out.push({ period_start: start, period_end: addDays(next, -1) });
    start = next;
  }
  return out;
}

export function nextDueAfter(periodStart: string, cycle: ArCycle, anchorDay: number) {
  return addCycle(periodStart, cycle === "quarterly" ? "quarterly" : "monthly", anchorDay);
}

/** Claim the counter in the same tx as the invoice insert. */
export async function nextInvoiceNumber(tx: ArTx): Promise<string> {
  const rows = await tx.query<{ claimed?: unknown; next_no?: unknown }>(
    "UPDATE mcubed_ar_invoice_counter SET next_no = next_no + 1 RETURNING next_no - 1 AS claimed, next_no"
  );
  const row = rows && rows[0];
  const claimed = Number(row && row.claimed != null ? row.claimed : row && row.next_no);
  if (!Number.isFinite(claimed)) {
    throw new Error("Invoice number counter is not initialized");
  }
  return formatMcbiNumber(claimed);
}
