import type { MomValueFormat } from "./types";

export function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatMoney(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(2) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function formatCount(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1000000) return (value < 0 ? "-" : "") + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return (value < 0 ? "-" : "") + (abs / 1000).toFixed(2) + "K";
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function formatPct(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1) + "%";
}

export function formatMomValue(value: number | null, format: MomValueFormat) {
  if (format === "money") return formatMoney(value);
  if (format === "pct") return formatPct(value);
  if (format === "weeks") {
    if (value == null || !Number.isFinite(value)) return "—";
    return value.toFixed(1);
  }
  if (format === "qty" || format === "count") return formatCount(value);
  return formatCount(value);
}

export function momDelta(current: number | null, prior: number | null) {
  if (current == null || prior == null || !Number.isFinite(current) || !Number.isFinite(prior)) {
    return { abs: null as number | null, pct: null as number | null };
  }
  const abs = current - prior;
  const pct = prior === 0 ? null : (abs / Math.abs(prior)) * 100;
  return { abs: abs, pct: pct };
}

export function formatDelta(current: number | null, prior: number | null, format: MomValueFormat) {
  const delta = momDelta(current, prior);
  if (delta.abs == null) return null;
  const sign = delta.abs > 0 ? "+" : delta.abs < 0 ? "−" : "";
  if (format === "pct") return sign + Math.abs(delta.abs).toFixed(1) + " pts";
  const formatted = formatMomValue(Math.abs(delta.abs), format);
  if (delta.pct == null || !Number.isFinite(delta.pct)) return sign + formatted;
  const pctSign = delta.pct > 0 ? "+" : "";
  return sign + formatted + " (" + pctSign + delta.pct.toFixed(1) + "%)";
}
