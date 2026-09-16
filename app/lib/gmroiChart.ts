import { fmtTurns } from "./inventoryRatios";

export type GmroiBarRow = {
  label: string;
  axisLabel: string;
  skuRank: number;
  overallRank: string;
  gmroi: number | null;
  gmroiInfinite?: boolean;
  chartGmroi: number;
  gmroiLabel: string;
  gmPct?: number | null;
  turns?: number | null;
  turnsInfinite?: boolean;
  value?: number;
  gp12w?: number;
  vendor?: string;
};

export type GmroiRankRow = {
  rank: string;
  uniform: number | null;
  variable: number | null;
  uniformInfinite?: boolean;
  variableInfinite?: boolean;
};

export type GmroiRankChartRow = {
  rank: string;
  uniform: number | null;
  variable: number | null;
  uniformLabel: string;
  variableLabel: string;
};

export function clipLabel(value: string, max = 14) {
  const text = String(value || "").trim() || "Unknown";
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + "…";
}

/** Independent axis so Highest and Lowest are not forced onto one scale. */
export function gmroiDomain(rows: { chartGmroi: number }[]): [number, number] {
  let min = 0;
  let max = 0;
  for (let i = 0; i < rows.length; i++) {
    const v = Number(rows[i].chartGmroi) || 0;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = Math.max(Math.abs(max), Math.abs(min), 0.5);
  const pad = span * 0.28;
  if (min >= 0) return [0, max + pad];
  if (max <= 0) return [min - pad, 0];
  return [min - pad, max + pad];
}

export function toSkuBarRows(rows: any[], limit = 10): GmroiBarRow[] {
  const out: GmroiBarRow[] = [];
  for (let i = 0; i < rows.length && out.length < limit; i++) {
    const row = rows[i] || {};
    if (row.gmroiInfinite) continue;
    const gmroi = row.gmroi == null || !Number.isFinite(Number(row.gmroi)) ? null : Number(row.gmroi);
    if (gmroi == null) continue;
    const prod = String(row.prod || row.label || "Unknown");
    const skuRank = out.length + 1;
    out.push({
      label: prod,
      axisLabel: "#" + skuRank + "  " + clipLabel(prod, 10),
      skuRank: skuRank,
      overallRank: row.rank ? String(row.rank) : "",
      gmroi: gmroi,
      gmroiInfinite: false,
      chartGmroi: gmroi,
      gmroiLabel: fmtTurns(gmroi, false),
      gmPct: row.gmPct,
      turns: row.turns,
      turnsInfinite: row.turnsInfinite,
      value: row.value,
      gp12w: row.gp12w,
      vendor: row.vendor,
    });
  }
  return out;
}

export function toRankChartRows(rows: GmroiRankRow[]): GmroiRankChartRow[] {
  return (rows || []).map((row) => ({
    rank: row.rank,
    uniform: row.uniformInfinite ? null : row.uniform,
    variable: row.variableInfinite ? null : row.variable,
    uniformLabel: fmtTurns(row.uniform, Boolean(row.uniformInfinite)),
    variableLabel: fmtTurns(row.variable, Boolean(row.variableInfinite)),
  }));
}

export function rankGmroiDomain(rows: GmroiRankChartRow[]): [number, number] {
  const values: { chartGmroi: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].uniform != null && Number.isFinite(Number(rows[i].uniform))) {
      values.push({ chartGmroi: Number(rows[i].uniform) });
    }
    if (rows[i].variable != null && Number.isFinite(Number(rows[i].variable))) {
      values.push({ chartGmroi: Number(rows[i].variable) });
    }
  }
  if (!values.length) return [0, 1];
  return gmroiDomain(values);
}

export function skuBarFill(tone: "high" | "low", value: number, index: number, count: number) {
  if (value < 0) return { fill: "#ef4444", fillOpacity: 1 };
  const t = count <= 1 ? 0 : index / (count - 1);
  return {
    fill: tone === "high" ? "#22c55e" : "#f97316",
    fillOpacity: 1 - t * 0.42,
  };
}
