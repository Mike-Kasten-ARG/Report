import { formatCard, formatMoneyExact, formatPct, formatRatio } from "./format/display";

export function fmtAcct(n: number | null | undefined) {
  return formatMoneyExact(n, "accounting");
}

export function fmtPct(n: number | null | undefined, alreadyPercent = false) {
  return formatPct(n, { alreadyPercent: alreadyPercent });
}

export function fmtRatio(n: number | null | undefined) {
  return formatRatio(n);
}

export function fmtDays(n: number | null | undefined) {
  return formatCard("days", n);
}

export function fmtCard(format: string, n: number | null | undefined) {
  if (format === "pct") return fmtPct(n);
  if (format === "ratio") return fmtRatio(n);
  if (format === "days") return fmtDays(n);
  return fmtAcct(n);
}
