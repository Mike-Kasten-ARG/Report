/**
 * Shared 2-second exec-scan tokens.
 * P0 polish (loading / format / predict) should import from here — do not fork names.
 */

export const HIERARCHY_TOKEN_KEYS = [
  "kpi-primary",
  "kpi-secondary",
  "alert-critical",
  "forecast",
  "commentary",
  "drill",
] as const;

export type HierarchyToken = (typeof HIERARCHY_TOKEN_KEYS)[number];

export type HierarchyTokenChannels = {
  /** Space-separated RGB channels, same shape as --m-text. */
  channels: string;
  hex: string;
};

/**
 * Semantic defaults on the Ask Mike (classic-teal) shell.
 * --kpi-primary / --commentary / --drill follow the active theme via CSS vars.
 * --alert-critical stays reserved red. --forecast stays a calmer cyan, not alarm.
 */
export const HIERARCHY_DEFAULTS: Record<HierarchyToken, HierarchyTokenChannels> = {
  "kpi-primary": { channels: "255 255 255", hex: "#ffffff" },
  "kpi-secondary": { channels: "138 168 196", hex: "#8aa8c4" },
  "alert-critical": { channels: "248 113 113", hex: "#f87171" },
  forecast: { channels: "94 168 186", hex: "#5ea8ba" },
  commentary: { channels: "138 168 196", hex: "#8aa8c4" },
  drill: { channels: "30 144 255", hex: "#1e90ff" },
};

export function hierarchyCssVar(token: HierarchyToken): string {
  return "--" + token;
}

export function hierarchyHexCssVar(token: HierarchyToken): string {
  return "--" + token + "-hex";
}
