export type ThemeId =
  | "classic-teal"
  | "classic-magenta"
  | "mediterranean-gold"
  | "midnight-blue"
  | "forest"
  | "slate"
  | "sunset-coral"
  | "violet"
  | "high-contrast"
  | "ocean"
  | "ember";

export type ThemeTokens = {
  dark: string;
  sidebar: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  accent2: string;
};

export type ColorScheme = {
  id: ThemeId;
  name: string;
  description: string;
  tokens: ThemeTokens;
};

export const DEFAULT_THEME_ID: ThemeId = "classic-teal";

/**
 * Frozen login-gate palette — the pre-rebrand plum/magenta shell.
 * Auth screens must keep this look even when the signed-in default shifts.
 */
export const LOGIN_GATE_TOKENS: ThemeTokens = {
  dark: "#1a1024",
  sidebar: "#130d1a",
  card: "#231a30",
  border: "#2d2240",
  text: "#ffffff",
  muted: "#9e8fb8",
  accent: "#c2185b",
  onAccent: "#ffffff",
  accent2: "#6d2b78",
};

export const THEME_TOKEN_KEYS: (keyof ThemeTokens)[] = [
  "dark",
  "sidebar",
  "card",
  "border",
  "text",
  "muted",
  "accent",
  "onAccent",
  "accent2",
];

/**
 * Signed-in chrome extras — ice plate for the navy wordmark, ice label for
 * small product eyebrows. Applied on authenticated themes only, never /login.
 */
export const CHROME_CONTRAST = {
  wordmarkPlate: "#eef6ff",
  brandLabel: "#e8f4ff",
};

/** Current production shell — default for existing users. */
export const COLOR_SCHEMES: ColorScheme[] = [
  {
    id: "classic-teal",
    name: "Ask Mike",
    description:
      "Default Ask Mike BI shell — deeper near-black chrome, brighter secondary text, and the logo's electric blue and cyan.",
    tokens: {
      dark: "#060c14",
      sidebar: "#03070c",
      card: "#162536",
      border: "#2f5a7a",
      text: "#ffffff",
      muted: "#c9dced",
      accent: "#1E90FF",
      onAccent: "#ffffff",
      accent2: "#00D4C8",
    },
  },
  {
    id: "classic-magenta",
    name: "Classic Magenta",
    description: "The original plum panels with the magenta accent.",
    tokens: LOGIN_GATE_TOKENS,
  },
  {
    id: "mediterranean-gold",
    name: "Mediterranean Gold",
    description: "Bronze night sky with Greco-Roman gold highlights.",
    tokens: {
      dark: "#16110c",
      sidebar: "#100c08",
      card: "#221c14",
      border: "#3d3426",
      text: "#ffffff",
      muted: "#c4b396",
      accent: "#d4a017",
      onAccent: "#1a1408",
      accent2: "#8c6a2a",
    },
  },
  {
    id: "midnight-blue",
    name: "Midnight Blue",
    description: "Deep navy chrome with a clear blue accent.",
    tokens: {
      dark: "#0b1220",
      sidebar: "#070d18",
      card: "#121a2c",
      border: "#1e2c48",
      text: "#ffffff",
      muted: "#8aa3c7",
      accent: "#3b82f6",
      onAccent: "#ffffff",
      accent2: "#1d4ed8",
    },
  },
  {
    id: "forest",
    name: "Forest",
    description: "Pine-dark panels with a living green accent.",
    tokens: {
      dark: "#0c1410",
      sidebar: "#08100c",
      card: "#14211a",
      border: "#1e3328",
      text: "#ffffff",
      muted: "#8fb8a0",
      accent: "#34d399",
      onAccent: "#052012",
      accent2: "#059669",
    },
  },
  {
    id: "slate",
    name: "Slate",
    description: "Cool graphite chrome — quiet and precise.",
    tokens: {
      dark: "#111318",
      sidebar: "#0c0e12",
      card: "#1a1e26",
      border: "#2c3340",
      text: "#ffffff",
      muted: "#a0a8b8",
      accent: "#94a3b8",
      onAccent: "#0b0f14",
      accent2: "#64748b",
    },
  },
  {
    id: "sunset-coral",
    name: "Sunset Coral",
    description: "Warm dusk panels with a coral accent.",
    tokens: {
      dark: "#1a1014",
      sidebar: "#140c10",
      card: "#271820",
      border: "#3d2430",
      text: "#ffffff",
      muted: "#d0a8b0",
      accent: "#fb7185",
      onAccent: "#2a0a10",
      accent2: "#e11d48",
    },
  },
  {
    id: "violet",
    name: "Violet",
    description: "Royal purple night with an iris accent.",
    tokens: {
      dark: "#140e22",
      sidebar: "#0e0a18",
      card: "#1e1633",
      border: "#32244d",
      text: "#ffffff",
      muted: "#c4b0e0",
      accent: "#a78bfa",
      onAccent: "#1a1030",
      accent2: "#7c3aed",
    },
  },
  {
    id: "high-contrast",
    name: "High Contrast",
    description: "Black shell, white borders, and a high-visibility yellow accent.",
    tokens: {
      dark: "#000000",
      sidebar: "#000000",
      card: "#0a0a0a",
      border: "#ffffff",
      text: "#ffffff",
      muted: "#e8e8e8",
      accent: "#ffe500",
      onAccent: "#000000",
      accent2: "#00e5ff",
    },
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Abyss teal with a bright aqua accent.",
    tokens: {
      dark: "#06161c",
      sidebar: "#041014",
      card: "#0c2430",
      border: "#184050",
      text: "#ffffff",
      muted: "#7ec8d8",
      accent: "#22d3ee",
      onAccent: "#042028",
      accent2: "#0284c7",
    },
  },
  {
    id: "ember",
    name: "Ember",
    description: "Charcoal embers with a furnace-orange accent.",
    tokens: {
      dark: "#180e0a",
      sidebar: "#120a08",
      card: "#241610",
      border: "#3d2418",
      text: "#ffffff",
      muted: "#d0b0a0",
      accent: "#f97316",
      onAccent: "#1a0a04",
      accent2: "#ea580c",
    },
  },
];

const SCHEME_BY_ID: Record<string, ColorScheme> = {};
for (let i = 0; i < COLOR_SCHEMES.length; i++) {
  SCHEME_BY_ID[COLOR_SCHEMES[i].id] = COLOR_SCHEMES[i];
}

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && !!SCHEME_BY_ID[value];
}

export function normalizeThemeId(value: unknown): ThemeId {
  if (isThemeId(value)) return value;
  return DEFAULT_THEME_ID;
}

export function getColorScheme(id?: unknown): ColorScheme {
  return SCHEME_BY_ID[normalizeThemeId(id)];
}

export function hexToRgbChannels(hex: string): string {
  const raw = String(hex || "").replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw.charAt(0) + raw.charAt(0) + raw.charAt(1) + raw.charAt(1) + raw.charAt(2) + raw.charAt(2)
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return "0 0 0";
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return r + " " + g + " " + b;
}

function srgbChannelLuminance(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const parts = hexToRgbChannels(hex).split(" ");
  const r = srgbChannelLuminance(Number(parts[0]));
  const g = srgbChannelLuminance(Number(parts[1]));
  const b = srgbChannelLuminance(Number(parts[2]));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

export function cssVarName(token: keyof ThemeTokens): string {
  if (token === "muted") return "--m-text-muted";
  if (token === "onAccent") return "--m-on-accent";
  if (token === "accent2") return "--m-accent-2";
  return "--m-" + token;
}

export function cssHexVarName(token: keyof ThemeTokens): string {
  return cssVarName(token) + "-hex";
}
