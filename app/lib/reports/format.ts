import type { ValueFormat } from "./types";

export function money(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) return sign + "$" + (abs / 1000000).toFixed(2) + "M";
  if (abs >= 1000) return sign + "$" + (abs / 1000).toFixed(0) + "K";
  return sign + "$" + abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function pct(value: unknown, alreadyPercent = false) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const v = alreadyPercent ? n : n * 100;
  const sign = v > 0 ? "+" : "";
  return sign + v.toFixed(1) + "%";
}

export function num(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export function int(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function formatValue(value: unknown, format?: ValueFormat) {
  if (format === "money") return money(value);
  if (format === "pct") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    const already = Math.abs(n) > 1.5;
    return pct(n, already);
  }
  if (format === "int") return int(value);
  if (format === "number") return num(value);
  if (value == null || value === "") return "—";
  return String(value);
}

export function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  const parts = path.split(".");
  let cur: unknown = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[parts[i]];
  }
  return cur;
}

export function asRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < value.length; i++) {
    const row = value[i];
    if (row && typeof row === "object" && !Array.isArray(row)) {
      out.push(row as Record<string, unknown>);
    }
  }
  return out;
}

export function asOfLabel(filters: { year: string; month: string }) {
  const now = new Date();
  const year = filters.year && filters.year !== "all" ? filters.year : String(now.getUTCFullYear());
  const month = filters.month && filters.month !== "all" ? filters.month : String(now.getUTCMonth() + 1);
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
  return d.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}
