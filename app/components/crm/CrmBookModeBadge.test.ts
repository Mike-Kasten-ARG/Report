import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio, DARK_THEME_TOKENS, LIGHT_THEME_TOKENS } from "../../lib/theme/appearance";
import {
  CRM_MASTER_BADGE_TONE,
  CRM_MANAGER_BADGE_TONE,
  CRM_SALESPERSON_BADGE_TONE,
  crmBookModeBadgeTone,
} from "./crmBookModeBadgeTone";

const here = dirname(fileURLToPath(import.meta.url));

function hexToRgb(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function mixHex(fg: string, bg: string, alpha: number) {
  const f = hexToRgb(fg);
  const b = hexToRgb(bg);
  function byte(n: number) {
    return Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  }
  return (
    "#" +
    byte(b.r * (1 - alpha) + f.r * alpha) +
    byte(b.g * (1 - alpha) + f.g * alpha) +
    byte(b.b * (1 - alpha) + f.b * alpha)
  );
}

/** Tailwind defaults plus theme tokens so reverting an ink class resolves and fails AA. */
const TAILWIND_HEX: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  "sky-100": "#e0f2fe",
  "sky-200": "#bae6fd",
  "sky-400": "#38bdf8",
  "sky-500": "#0ea5e9",
  "sky-700": "#0369a1",
  "sky-800": "#075985",
  "sky-900": "#0c4a6e",
  "blue-800": "#1e40af",
  "blue-900": "#1e3a8a",
  "teal-800": "#115e59",
  "teal-900": "#134e4a",
};

function themeTokenHex(token: string, theme: "light" | "dark"): string | null {
  const tokens = theme === "light" ? LIGHT_THEME_TOKENS : DARK_THEME_TOKENS;
  if (token === "m-text") return tokens.text;
  if (token === "m-text-muted") return tokens.muted;
  if (token === "m-accent") return tokens.accent;
  if (token === "m-accent-2") return tokens.accent2;
  if (token === "m-card") return tokens.card;
  if (token === "m-dark") return tokens.dark;
  if (token === "m-sidebar") return tokens.sidebar;
  if (token === "m-border") return tokens.border;
  if (token === "m-on-accent") return tokens.onAccent;
  return null;
}

function tokenHex(token: string, theme: "light" | "dark"): string {
  const fromTheme = themeTokenHex(token, theme);
  if (fromTheme) return fromTheme;
  const fromTw = TAILWIND_HEX[token];
  assert.ok(fromTw, "unknown badge color token " + token);
  return fromTw;
}

type ParsedTone = {
  fillToken: string;
  fillAlpha: number;
  lightInk: string;
  darkInk: string;
};

function parseTone(classes: string): ParsedTone {
  const parts = String(classes || "").split(/\s+/);
  let fillToken = "";
  let fillAlpha = 1;
  let lightInk = "";
  let darkInk = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const bg = /^bg-([a-z0-9-]+)\/(\d+)$/.exec(part);
    if (bg) {
      fillToken = bg[1];
      fillAlpha = Number(bg[2]) / 100;
      continue;
    }
    const darkText = /^dark:text-([a-z0-9-]+)$/.exec(part);
    if (darkText) {
      darkInk = darkText[1];
      continue;
    }
    const text = /^text-([a-z0-9-]+)$/.exec(part);
    if (text) lightInk = text[1];
  }
  assert.ok(fillToken, "tone missing bg- token: " + classes);
  assert.ok(lightInk, "tone missing text- token: " + classes);
  return { fillToken: fillToken, fillAlpha: fillAlpha, lightInk: lightInk, darkInk: darkInk || lightInk };
}

function lightFill(tone: ParsedTone, surface: string) {
  return mixHex(tokenHex(tone.fillToken, "light"), surface, tone.fillAlpha);
}

function darkFill(tone: ParsedTone, surface: string) {
  return mixHex(tokenHex(tone.fillToken, "dark"), surface, tone.fillAlpha);
}

test("badge tones are the classes crmBookModeBadgeTone returns", function () {
  assert.equal(crmBookModeBadgeTone("salesperson"), CRM_SALESPERSON_BADGE_TONE);
  assert.equal(crmBookModeBadgeTone("master"), CRM_MASTER_BADGE_TONE);
  assert.equal(crmBookModeBadgeTone("manager"), CRM_MANAGER_BADGE_TONE);
  const src = readFileSync(join(here, "CrmBookModeBadge.tsx"), "utf8");
  assert.match(src, /crmBookModeBadgeTone\(role, pending\)/);
  assert.match(src, /from "\.\/crmBookModeBadgeTone"/);
  const tw = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");
  assert.match(tw, /darkMode:\s*\[\s*"selector",\s*'\[data-theme="dark"\]'\s*\]/);
});

function minLightRatio(classes: string) {
  const tone = parseTone(classes);
  const ink = tokenHex(tone.lightInk, "light");
  const surfaces = ["#ffffff", LIGHT_THEME_TOKENS.dark, LIGHT_THEME_TOKENS.sidebar];
  let min = Infinity;
  for (let i = 0; i < surfaces.length; i++) {
    const ratio = contrastRatio(ink, lightFill(tone, surfaces[i]));
    if (ratio < min) min = ratio;
  }
  return min;
}

test("salesperson / master / manager Light ink meets 4.5:1 from the live tone classes; Dark stays AA", function () {
  const sales = parseTone(crmBookModeBadgeTone("salesperson"));
  const master = parseTone(crmBookModeBadgeTone("master"));
  const manager = parseTone(crmBookModeBadgeTone("manager"));

  const lightSurfaces = {
    white: "#ffffff",
    page: LIGHT_THEME_TOKENS.dark,
    sidebar: LIGHT_THEME_TOKENS.sidebar,
  };
  const darkSurfaces = {
    card: DARK_THEME_TOKENS.card,
    sidebar: DARK_THEME_TOKENS.sidebar,
  };
  const pills = [
    { name: "salesperson", tone: sales },
    { name: "master", tone: master },
    { name: "manager", tone: manager },
  ];
  const lightNames = Object.keys(lightSurfaces) as Array<keyof typeof lightSurfaces>;
  for (let i = 0; i < pills.length; i++) {
    const pill = pills[i];
    const ink = tokenHex(pill.tone.lightInk, "light");
    for (let j = 0; j < lightNames.length; j++) {
      const surfaceName = lightNames[j];
      const fill = lightFill(pill.tone, lightSurfaces[surfaceName]);
      const ratio = contrastRatio(ink, fill);
      assert.ok(
        ratio >= 4.5,
        pill.name + " Light " + pill.tone.lightInk + " on " + surfaceName + " " + fill + " is " + ratio.toFixed(3) + ":1"
      );
    }
    const darkInk = tokenHex(pill.tone.darkInk, "dark");
    const darkNames = Object.keys(darkSurfaces) as Array<keyof typeof darkSurfaces>;
    for (let k = 0; k < darkNames.length; k++) {
      const surfaceName = darkNames[k];
      const fill = darkFill(pill.tone, darkSurfaces[surfaceName]);
      const ratio = contrastRatio(darkInk, fill);
      assert.ok(
        ratio >= 4.5,
        pill.name + " Dark " + pill.tone.darkInk + " on " + surfaceName + " " + fill + " is " + ratio.toFixed(3) + ":1"
      );
    }
  }
  assert.ok(
    contrastRatio(LIGHT_THEME_TOKENS.accent, lightFill(master, LIGHT_THEME_TOKENS.dark)) < 4.5,
    "m-accent on Master page fill must stay below 4.5:1 so Light ink is darker than accent"
  );
  assert.ok(minLightRatio(CRM_SALESPERSON_BADGE_TONE.replace("text-sky-700", "text-sky-100")) < 4.5);
  assert.ok(minLightRatio(CRM_MASTER_BADGE_TONE.replace("text-m-text", "text-white")) < 4.5);
  assert.ok(minLightRatio(CRM_MANAGER_BADGE_TONE.replace("text-m-text", "text-white")) < 4.5);
  assert.ok(minLightRatio(CRM_MASTER_BADGE_TONE.replace("text-m-text", "text-m-accent")) < 4.5);
});
