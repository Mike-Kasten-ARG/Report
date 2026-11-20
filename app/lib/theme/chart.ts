/**
 * Chart ink that follows html[data-theme] tokens.
 * Recharts needs resolved hex/rgb — read computed CSS variables.
 */
import { LIGHT_CHART_GRID_HEX } from "./appearance";

export type ChartTheme = {
  tick: { fill: string; fontSize: number };
  grid: string;
  cursor: string;
  legend: { color: string; fontSize: number };
  tooltip: { background: string; border: string; color: string };
  palette: string[];
};

const FALLBACK_DARK: ChartTheme = {
  tick: { fill: "#8aa8c4", fontSize: 11 },
  grid: "#1e3348",
  cursor: "rgba(30,144,255,0.12)",
  legend: { color: "#8aa8c4", fontSize: 11 },
  tooltip: { background: "#0a1018", border: "#1e3348", color: "#ffffff" },
  palette: ["#1E90FF", "#00D4C8", "#5ea8ba", "#3b82f6", "#22c55e"],
};

const FALLBACK_LIGHT: ChartTheme = {
  tick: { fill: "#3a4f66", fontSize: 11 },
  grid: LIGHT_CHART_GRID_HEX,
  cursor: "rgba(11,87,208,0.12)",
  legend: { color: "#3a4f66", fontSize: 11 },
  tooltip: { background: "#ffffff", border: "#8ea0b5", color: "#102033" },
  palette: ["#0b57d0", "#0f766e", "#b45309", "#0369a1", "#15803d"],
};

function readVar(root: HTMLElement, name: string) {
  const value = getComputedStyle(root).getPropertyValue(name).trim();
  return value || "";
}

function hexOr(value: string, fallback: string) {
  return value || fallback;
}

export function chartThemeFromDocument(root?: HTMLElement | null): ChartTheme {
  if (typeof document === "undefined") return FALLBACK_DARK;
  const el = root || document.documentElement;
  const appearance = el.getAttribute("data-theme") === "light" ? "light" : "dark";
  const fallback = appearance === "light" ? FALLBACK_LIGHT : FALLBACK_DARK;
  const muted = hexOr(readVar(el, "--chart-tick-hex") || readVar(el, "--m-text-muted-hex"), fallback.tick.fill);
  const grid = hexOr(readVar(el, "--chart-grid-hex") || readVar(el, "--m-border-hex"), fallback.grid);
  const text = hexOr(readVar(el, "--m-text-hex"), fallback.tooltip.color);
  const dark = hexOr(readVar(el, "--m-dark-hex"), fallback.tooltip.background);
  const card = hexOr(readVar(el, "--m-card-hex"), dark);
  const accent = hexOr(readVar(el, "--m-accent-hex"), fallback.palette[0]);
  const accent2 = hexOr(readVar(el, "--m-accent-2-hex"), fallback.palette[1]);
  const p1 = hexOr(readVar(el, "--chart-1"), accent);
  const p2 = hexOr(readVar(el, "--chart-2"), accent2);
  const p3 = hexOr(readVar(el, "--chart-3"), fallback.palette[2]);
  const p4 = hexOr(readVar(el, "--chart-4"), fallback.palette[3]);
  const p5 = hexOr(readVar(el, "--chart-5"), fallback.palette[4]);
  return {
    tick: { fill: muted, fontSize: 11 },
    grid: grid,
    cursor: appearance === "light" ? "rgba(11,87,208,0.12)" : "rgba(30,144,255,0.12)",
    legend: { color: muted, fontSize: 11 },
    tooltip: { background: card, border: grid, color: text },
    palette: [p1, p2, p3, p4, p5],
  };
}

export function fallbackChartTheme(appearance: "dark" | "light"): ChartTheme {
  return appearance === "light" ? FALLBACK_LIGHT : FALLBACK_DARK;
}
