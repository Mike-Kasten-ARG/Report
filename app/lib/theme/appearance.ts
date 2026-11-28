/**
 * Light / dark appearance. Separate from Workspace color schemes
 * (classic-teal, etc.). Client-only — localStorage, no DB / cookie / env.
 */
import { hexToRgbChannels, type ThemeTokens } from "./schemes";

export const APPEARANCE_STORAGE_KEY = "askmike.theme";
export type Appearance = "dark" | "light";
export const DEFAULT_APPEARANCE: Appearance = "dark";

export const DARK_THEME_TOKENS: ThemeTokens = {
  dark: "#0a1018",
  sidebar: "#070c12",
  card: "#121a28",
  border: "#1e3348",
  text: "#ffffff",
  muted: "#8aa8c4",
  accent: "#1E90FF",
  onAccent: "#ffffff",
  accent2: "#00D4C8",
};

/** Light chrome. Accents are darkened vs the dark shell so body text stays WCAG AA. */
export const LIGHT_THEME_TOKENS: ThemeTokens = {
  dark: "#f3f6fa",
  sidebar: "#ffffff",
  card: "#ffffff",
  border: "#8ea0b5",
  text: "#102033",
  muted: "#3a4f66",
  accent: "#0b57d0",
  onAccent: "#ffffff",
  accent2: "#0f766e",
};

/** Light CartesianGrid. `--m-border-hex` #8ea0b5 is 2.68:1 on white. */
export const LIGHT_CHART_GRID_HEX = "#7a8ea6";

/**
 * Light Paid on Time overlapping strokes. Generic Light remaps turn both
 * series into nearby blues (~1.08:1). This pair is ≥3:1; Dark JSX hexes stay.
 */
export const LIGHT_AR_PAID_ON_TIME_STROKES = {
  discounted: "#3b82f6",
  nonDiscounted: "#102033",
} as const;

export const LIGHT_HIERARCHY = {
  "alert-critical": { channels: "185 28 28", hex: "#b91c1c" },
  forecast: { channels: "12 101 124", hex: "#0c657c" },
  "alert-ok": { channels: "22 101 52", hex: "#166534" },
  "alert-ok-bg": { channels: "220 252 231", hex: "#dcfce7" },
} as const;

/**
 * Supplier Reliability "Not enough history to flag this" badge.
 * Tailwind yellow-200 (#fef08a) is 1.16:1 on white — fails WCAG AA.
 * Light uses amber-800 (#92400e); dark keeps yellow-200 on the navy card.
 */
export const INSUFFICIENT_HISTORY_FLAG = {
  darkFg: "#fef08a",
  lightFg: "#92400e",
} as const;

/**
 * Light-only chart ink remaps. Dark keeps the `from` hex in JSX.
 * Graphics need ≥3:1; legend/label text needs ≥4.5:1 on white.
 */
export type LightChartRemap = {
  from: string;
  to: string;
  cssVar: string | null;
  minGraphics: number;
  minText: number;
  label: string;
};

export const LIGHT_CHART_SERIES_REMAP: LightChartRemap[] = [
  { from: "#93c5fd", to: "#0369a1", cssVar: "--chart-4", minGraphics: 3, minText: 4.5, label: "Invoices / Backorder rate" },
  { from: "#3b82f6", to: "#0369a1", cssVar: "--chart-4", minGraphics: 3, minText: 4.5, label: "Working Capital MoM / operating / On Time / GMROI" },
  { from: "#c4a574", to: "#b45309", cssVar: "--chart-3", minGraphics: 3, minText: 4.5, label: "Gross Margin % / Late" },
  { from: "#a78bfa", to: "#6d28d9", cssVar: null, minGraphics: 3, minText: 4.5, label: "Warehouse Committed" },
  { from: "#22c55e", to: "#15803d", cssVar: "--chart-5", minGraphics: 3, minText: 4.5, label: "Warehouse Fill %" },
  { from: "#7dd3fc", to: "#0369a1", cssVar: "--chart-4", minGraphics: 3, minText: 4.5, label: "Writers / backorder bars / Received / Prior-year Return-Voided" },
  { from: "#f97316", to: "#b45309", cssVar: "--chart-3", minGraphics: 3, minText: 4.5, label: "Quick Ratio / GMROI Variable / Budget Actual" },
  { from: "#14b8a6", to: "#0f766e", cssVar: "--m-accent-2-hex", minGraphics: 3, minText: 4.5, label: "Ending cash" },
  { from: "#f59e0b", to: "#b45309", cssVar: "--chart-3", minGraphics: 3, minText: 4.5, label: "Investing" },
];

/** Stroke/fill already follow tokens; legend text/icons still inherit the raw hex. */
export const LIGHT_CHART_LEGEND_REMAP: LightChartRemap[] = [
  { from: "#c2185b", to: LIGHT_THEME_TOKENS.accent, cssVar: "--m-accent-hex", minGraphics: 3, minText: 4.5, label: "Writers Lines / Backordered" },
  { from: "#9e8fb8", to: LIGHT_THEME_TOKENS.muted, cssVar: "--m-text-muted-hex", minGraphics: 3, minText: 4.5, label: "GL Budget / Future" },
  { from: "#60a5fa", to: LIGHT_HIERARCHY.forecast.hex, cssVar: "--forecast-hex", minGraphics: 3, minText: 4.5, label: "Remaining #60a5fa series" },
];

export function isAppearance(value: unknown): value is Appearance {
  return value === "dark" || value === "light";
}

export function normalizeAppearance(value: unknown): Appearance {
  return value === "light" ? "light" : "dark";
}

export function readStoredAppearance(): Appearance {
  try {
    return normalizeAppearance(localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function persistAppearance(appearance: Appearance) {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, normalizeAppearance(appearance));
  } catch {
    /* ignore quota / private mode */
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = String(hex || "").replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw.charAt(0) + raw.charAt(0) + raw.charAt(1) + raw.charAt(1) + raw.charAt(2) + raw.charAt(2)
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function channelLum(v: number) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function contrastRatio(foreground: string, background: string) {
  const a = hexToRgb(foreground);
  const b = hexToRgb(background);
  const la = 0.2126 * channelLum(a.r) + 0.7152 * channelLum(a.g) + 0.0722 * channelLum(a.b);
  const lb = 0.2126 * channelLum(b.r) + 0.7152 * channelLum(b.g) + 0.0722 * channelLum(b.b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Darken fill used when white-on-accent fails AA (classic-teal / login-gate / midnight-blue). */
export const AA_DARK_PRIMARY_FILL = "#1565c0";
export const AA_DARK_PRIMARY_ON = "#ffffff";

export function blendHexOver(fgHex: string, bgHex: string, alpha: number) {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  return rgbToHex(alpha * fg.r + (1 - alpha) * bg.r, alpha * fg.g + (1 - alpha) * bg.g, alpha * fg.b + (1 - alpha) * bg.b);
}

/** Text-on-fill after `hover:opacity-90` composites the whole button onto `surface`. */
export function contrastOnHover(ink: string, fill: string, surface: string, opacity = 0.9) {
  return contrastRatio(blendHexOver(ink, surface, opacity), blendHexOver(fill, surface, opacity));
}

export type PrimaryButtonPaint = { bg: string; fg: string };

/**
 * Dark primary fill/ink. Keep the scheme accent when onAccent already meets 4.5:1.
 * Only classic-teal, login-gate, and midnight-blue (white-on-accent fails) get a darker
 * fill, always paired with white so dark ink cannot land on #1565c0.
 */
export function primaryButtonPaint(tokens: ThemeTokens): PrimaryButtonPaint {
  if (contrastRatio(tokens.onAccent, tokens.accent) >= 4.5) {
    return { bg: tokens.accent, fg: tokens.onAccent };
  }
  return { bg: AA_DARK_PRIMARY_FILL, fg: AA_DARK_PRIMARY_ON };
}

function rgbToHex(r: number, g: number, b: number) {
  function byte(n: number) {
    const h = Math.max(0, Math.min(255, Math.round(n))).toString(16);
    return h.length === 1 ? "0" + h : h;
  }
  return "#" + byte(r) + byte(g) + byte(b);
}

function darkenHex(hex: string, amount: number) {
  const c = hexToRgb(hex);
  return rgbToHex(c.r * (1 - amount), c.g * (1 - amount), c.b * (1 - amount));
}

/** Darken a color until it meets AA against the background, or return the last step. */
export function contrastSafeOn(foreground: string, background: string, min = 4.5) {
  let current = foreground;
  if (contrastRatio(current, background) >= min) return current;
  for (let i = 0; i < 14; i++) {
    current = darkenHex(current, 0.1);
    if (contrastRatio(current, background) >= min) return current;
  }
  return current;
}

export function lightTokensForScheme(scheme: ThemeTokens): ThemeTokens {
  const bg = LIGHT_THEME_TOKENS.card;
  const accent = contrastSafeOn(scheme.accent || LIGHT_THEME_TOKENS.accent, bg);
  const accent2 = contrastSafeOn(scheme.accent2 || LIGHT_THEME_TOKENS.accent2, bg);
  const onAccent = contrastRatio(scheme.onAccent || "#ffffff", accent) >= 4.5 ? scheme.onAccent : "#ffffff";
  const onAccentSafe = contrastRatio(onAccent, accent) >= 4.5 ? onAccent : LIGHT_THEME_TOKENS.text;
  return {
    dark: LIGHT_THEME_TOKENS.dark,
    sidebar: LIGHT_THEME_TOKENS.sidebar,
    card: LIGHT_THEME_TOKENS.card,
    border: LIGHT_THEME_TOKENS.border,
    text: LIGHT_THEME_TOKENS.text,
    muted: LIGHT_THEME_TOKENS.muted,
    accent: accent,
    onAccent: onAccentSafe,
    accent2: accent2,
  };
}

export function appearanceTokens(appearance: Appearance, scheme?: ThemeTokens): ThemeTokens {
  if (normalizeAppearance(appearance) === "light") {
    return scheme ? lightTokensForScheme(scheme) : LIGHT_THEME_TOKENS;
  }
  return scheme || DARK_THEME_TOKENS;
}

export function applyAppearanceAttribute(root: HTMLElement, appearance: Appearance) {
  const mode = normalizeAppearance(appearance);
  root.setAttribute("data-theme", mode);
  root.style.colorScheme = mode;
}

/** Tiny first-paint script. Dark is the default; light is opt-in via askmike.theme. */
export const APPEARANCE_BOOTSTRAP_SCRIPT =
  "(function(){try{var k=" +
  JSON.stringify(APPEARANCE_STORAGE_KEY) +
  ";var t='dark';try{t=localStorage.getItem(k)||t}catch(e){}" +
  "if(t!=='light')t='dark';var r=document.documentElement;r.setAttribute('data-theme',t);" +
  "r.style.colorScheme=t;}catch(e){}})();";

export function cssChannels(hex: string) {
  return hexToRgbChannels(hex);
}
