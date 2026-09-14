export function fmtAcct(n: number | null | undefined) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Number(n);
  const abs = Math.abs(v);
  const body = "$" + abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? "(" + body + ")" : body;
}

export function fmtPct(n: number | null | undefined, alreadyPercent = false) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = alreadyPercent ? Number(n) : Number(n) * 100;
  return v.toFixed(1) + "%";
}

export function fmtRatio(n: number | null | undefined) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return Number(n).toFixed(2) + "x";
}

export function fmtDays(n: number | null | undefined) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return Number(n).toFixed(1);
}

export function fmtCard(format: string, n: number | null | undefined) {
  if (format === "pct") return fmtPct(n);
  if (format === "ratio") return fmtRatio(n);
  if (format === "days") return fmtDays(n);
  return fmtAcct(n);
}
