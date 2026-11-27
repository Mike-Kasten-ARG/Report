import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  APPEARANCE_BOOTSTRAP_SCRIPT,
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  LIGHT_AR_PAID_ON_TIME_STROKES,
  LIGHT_CHART_GRID_HEX,
  LIGHT_CHART_LEGEND_REMAP,
  LIGHT_CHART_SERIES_REMAP,
  LIGHT_HIERARCHY,
  LIGHT_THEME_TOKENS,
  DARK_THEME_TOKENS,
  INSUFFICIENT_HISTORY_FLAG,
  appearanceTokens,
  contrastRatio,
  isAppearance,
  lightTokensForScheme,
  normalizeAppearance,
} from "./appearance";
import { HIERARCHY_DEFAULTS } from "./hierarchy";
import { COLOR_SCHEMES, LOGIN_GATE_TOKENS } from "./schemes";
import { THEME_BOOTSTRAP_SCRIPT, THEME_STORAGE_KEY } from "./apply";

test("appearance storage key is askmike.theme and dark is the default", function () {
  assert.equal(APPEARANCE_STORAGE_KEY, "askmike.theme");
  assert.equal(DEFAULT_APPEARANCE, "dark");
  assert.equal(normalizeAppearance("light"), "light");
  assert.equal(normalizeAppearance("dark"), "dark");
  assert.equal(normalizeAppearance("classic-teal"), "dark");
  assert.equal(normalizeAppearance(null), "dark");
  assert.equal(isAppearance("light"), true);
  assert.equal(isAppearance("classic-teal"), false);
  assert.equal(THEME_STORAGE_KEY, "mcubed-theme");
});

test("light and dark token sets meet WCAG AA for text and controls", function () {
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.text, LIGHT_THEME_TOKENS.dark) >= 4.5, "page text");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.text, LIGHT_THEME_TOKENS.card) >= 4.5, "card text");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.muted, LIGHT_THEME_TOKENS.card) >= 4.5, "muted on card");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.muted, LIGHT_THEME_TOKENS.dark) >= 4.5, "muted on page");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.accent, LIGHT_THEME_TOKENS.card) >= 4.5, "accent text");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.accent2, LIGHT_THEME_TOKENS.card) >= 4.5, "accent2 text");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.onAccent, LIGHT_THEME_TOKENS.accent) >= 4.5, "on accent");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-critical"].hex, LIGHT_THEME_TOKENS.card) >= 4.5, "alert");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-critical"].hex, "#ffffff") >= 4.5, "alert on white");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-critical"].hex, "#fee2e2") >= 4.5, "alert on light pink");
  assert.ok(contrastRatio("#f87171", LIGHT_THEME_TOKENS.card) < 4.5, "red-400 fails on light card");
  assert.ok(contrastRatio("#60a5fa", LIGHT_THEME_TOKENS.card) < 4.5, "fill-legend blue fails on light card");
  assert.ok(contrastRatio("#60a5fa", "#ffffff") < 3, "raw #60a5fa fails graphical 3:1 on white");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.accent2, LIGHT_THEME_TOKENS.card) >= 4.5, "fill-legend teal");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.accent2, "#ffffff") >= 4.5, "fill-legend teal on white");
  assert.ok(contrastRatio(LIGHT_HIERARCHY.forecast.hex, "#ffffff") >= 3, "remaining #60a5fa series on white");
  assert.ok(contrastRatio(LIGHT_HIERARCHY.forecast.hex, "#ffffff") >= 4.5, "remaining #60a5fa series as text");
  assert.notEqual(LIGHT_THEME_TOKENS.accent2, LIGHT_THEME_TOKENS.accent);
  assert.notEqual(LIGHT_HIERARCHY.forecast.hex.toLowerCase(), LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual(LIGHT_HIERARCHY.forecast.hex.toLowerCase(), LIGHT_THEME_TOKENS.accent2.toLowerCase());
  assert.ok(contrastRatio(LIGHT_HIERARCHY.forecast.hex, LIGHT_THEME_TOKENS.card) >= 4.5, "forecast");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-ok"].hex, LIGHT_THEME_TOKENS.card) >= 4.5, "ok on card");
  assert.ok(contrastRatio(LIGHT_HIERARCHY["alert-ok"].hex, LIGHT_HIERARCHY["alert-ok-bg"].hex) >= 4.5, "ok on pill");
  assert.ok(contrastRatio(DARK_THEME_TOKENS.text, DARK_THEME_TOKENS.dark) >= 4.5, "dark page text");
  assert.ok(contrastRatio(DARK_THEME_TOKENS.muted, DARK_THEME_TOKENS.dark) >= 4.5, "dark muted");
  assert.ok(contrastRatio("#60a5fa", DARK_THEME_TOKENS.card) >= 4.5, "dark Fill % legend");
  assert.ok(contrastRatio("#60a5fa", DARK_THEME_TOKENS.card) >= 3, "dark Fill % line");
  assert.ok(contrastRatio("#c2185b", DARK_THEME_TOKENS.card) < 3, "raw Backorder magenta fails dark 3:1");
  assert.ok(contrastRatio("#f87171", DARK_THEME_TOKENS.card) >= 4.5, "dark Backorder legend");
  assert.ok(contrastRatio("#f87171", DARK_THEME_TOKENS.card) >= 3, "dark Backorder line");
  assert.notEqual("#60a5fa".toLowerCase(), DARK_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual("#f87171".toLowerCase(), DARK_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual("#f87171".toLowerCase(), "#60a5fa".toLowerCase());
});

test("Supplier Reliability insufficient-history badge meets WCAG AA in light and dark", function () {
  assert.ok(contrastRatio("#fef08a", "#ffffff") < 4.5, "pale yellow-200 on white is the CPO nit");
  assert.equal(INSUFFICIENT_HISTORY_FLAG.darkFg.toLowerCase(), "#fef08a");
  assert.equal(INSUFFICIENT_HISTORY_FLAG.lightFg.toLowerCase(), "#92400e");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.darkFg, DARK_THEME_TOKENS.card) >= 4.5, "dark card text");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.darkFg, DARK_THEME_TOKENS.dark) >= 4.5, "dark page text");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.lightFg, LIGHT_THEME_TOKENS.card) >= 4.5, "light card text");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.lightFg, LIGHT_THEME_TOKENS.dark) >= 4.5, "light page text");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.lightFg, "#ffffff") >= 4.5, "light white");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.darkFg, DARK_THEME_TOKENS.card) >= 3, "dark graphic");
  assert.ok(contrastRatio(INSUFFICIENT_HISTORY_FLAG.lightFg, LIGHT_THEME_TOKENS.card) >= 3, "light graphic");
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  assert.match(css, /\.ui-insufficient-flag\s*\{[\s\S]*?#fef08a/);
  assert.match(css, /html\[data-theme="light"\] \.ui-insufficient-flag[\s\S]*?#92400e/);
  const badge = readFileSync(join(process.cwd(), "app/components/PredictionCredibility.tsx"), "utf8");
  assert.match(badge, /ui-insufficient-flag/);
  assert.match(badge, /Not enough history to flag this/);
});

test("lightTokensForScheme keeps light chrome and contrast-safe accents", function () {
  const light = lightTokensForScheme(LOGIN_GATE_TOKENS);
  assert.equal(light.dark, LIGHT_THEME_TOKENS.dark);
  assert.equal(light.card, LIGHT_THEME_TOKENS.card);
  assert.ok(contrastRatio(light.accent, light.card) >= 4.5);
  assert.ok(contrastRatio(light.onAccent, light.accent) >= 4.5);
  assert.deepEqual(appearanceTokens("dark", LOGIN_GATE_TOKENS), LOGIN_GATE_TOKENS);
  assert.deepEqual(appearanceTokens("light"), LIGHT_THEME_TOKENS);
});

test("first-paint scripts use askmike.theme and do not flash light as default", function () {
  assert.match(APPEARANCE_BOOTSTRAP_SCRIPT, /askmike\.theme/);
  assert.match(APPEARANCE_BOOTSTRAP_SCRIPT, /data-theme/);
  assert.match(APPEARANCE_BOOTSTRAP_SCRIPT, /if\(t!=='light'\)t='dark'/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /askmike\.theme/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /data-color-scheme/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /mode==='light'/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /--m-btn-primary-bg/);
  assert.match(THEME_BOOTSTRAP_SCRIPT, /--m-btn-primary-fg/);
});

test("root layout applies appearance before first paint", function () {
  const layout = readFileSync(join(process.cwd(), "app/layout.tsx"), "utf8");
  assert.match(layout, /askmike-theme-bootstrap/);
  assert.match(layout, /APPEARANCE_BOOTSTRAP_SCRIPT/);
  assert.match(layout, /data-theme="dark"/);
  assert.match(layout, /data-color-scheme=\{themeId\}/);
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  assert.match(css, /html\[data-theme="light"\]/);
  assert.match(css, /html\[data-theme="dark"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#8aa8c4"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#1E90FF"\]/);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#60a5fa"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#60a5fa"\]/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \[stroke="#60a5fa"\]/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \.recharts-legend-item-text/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \[stroke="#60a5fa"\][\s\S]*?fill:\s*none/);
  assert.match(css, /html\[data-theme="light"\] \.text-red-400/);
  assert.match(css, /html\[data-theme="light"\] \.ask-md pre/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table thead th/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table tbody tr:nth-child\(even\)/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table tbody tr:hover/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table tbody tr:nth-child\(even\) td\.dt-sticky-fill/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table tbody tr:hover td\.dt-sticky-fill/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table tbody tr:nth-child\(even\):hover td\.dt-sticky-fill/);
  assert.match(css, /html\[data-theme="light"\] \.app-main table\.table-wide tbody tr:hover/);
  assert.match(css, /html\[data-theme="light"\] \.text-green-200/);
  assert.match(css, /html\[data-theme="light"\] \.text-yellow-200/);
  assert.match(css, /html\[data-theme="light"\] \.ui-insufficient-flag/);
  assert.match(css, /html\[data-theme="light"\] \.bg-green-500\\\/10/);
  assert.match(css, /html\[data-theme="light"\] \.bg-red-500\\\/10/);
  assert.match(css, /html\[data-theme="light"\] \.brand-mark-full-on-dark/);
  assert.match(css, /html\[data-theme="light"\] \.text-\\\[\\#ffb4c6\\\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#7c4dff"\]/);
  assert.match(css, /html\[data-theme="light"\] \.bg-\\\[\\#1a1226\\\]/);
  assert.match(css, /html\[data-theme="light"\] \.hover\\:bg-white\\\/\\\[0\\\.03\\\]:hover/);
  assert.match(css, /html\[data-theme="light"\] \.lg\\:text-white\\\/90/);
  assert.match(css, /html\[data-theme="light"\] \.kpi-card-value\.text-2xl/);
  assert.match(css, /html\[data-theme="light"\] \.collections-kpi-value/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\] \.brief-compare-chart/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*bg-red-500/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*tbody tr:nth-child\(even\)/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*tbody tr:hover/);
  assert.doesNotMatch(css, /^\[fill="#8aa8c4"\]/m);
});

test("light theme remaps every #60a5fa series; Fill % stays an unfilled teal line", function () {
  const root = join(process.cwd(), "app");
  const hits: string[] = [];
  function walk(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx|css)$/.test(entry.name) || entry.name.endsWith(".test.ts")) continue;
      const src = readFileSync(full, "utf8");
      if (/#60a5fa/i.test(src)) hits.push(relative(process.cwd(), full).split("\\").join("/"));
    }
  }
  walk(root);
  hits.sort();
  assert.ok(hits.indexOf("app/globals.css") >= 0);
  assert.ok(hits.indexOf("app/components/OpsOverviewCharts.tsx") >= 0);
  assert.ok(hits.indexOf("app/operations-dash/warehouse/page.tsx") >= 0);
  assert.ok(hits.indexOf("app/operations-dash/writers/page.tsx") >= 0);
  assert.ok(hits.indexOf("app/gl-dash/overview/page.tsx") >= 0);
  assert.ok(hits.indexOf("app/gl-dash/ratios/page.tsx") >= 0);
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  function block(selector: string) {
    const idx = css.indexOf(selector);
    assert.ok(idx >= 0, "missing " + selector);
    const open = css.indexOf("{", idx);
    const close = css.indexOf("}", open);
    return css.slice(idx, close + 1);
  }
  const stroke = block('html[data-theme="light"] [stroke="#60a5fa"]');
  const fill = block('html[data-theme="light"] [fill="#60a5fa"]');
  const fillRates = block('html[data-theme="light"] .ops-fill-rates-chart [stroke="#60a5fa"]');
  assert.match(stroke, /--forecast-hex/);
  assert.doesNotMatch(stroke, /fill:/);
  assert.match(fill, /--forecast-hex/);
  assert.doesNotMatch(fill, /stroke:/);
  assert.match(fillRates, /--m-accent-2-hex/);
  assert.match(fillRates, /fill:\s*none/);
  assert.doesNotMatch(fillRates, /--m-accent-hex/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#60a5fa/);
  const charts = readFileSync(join(process.cwd(), "app/components/OpsOverviewCharts.tsx"), "utf8");
  assert.match(charts, /fill="none"/);
});

test("light #60a5fa legend labels remap app-wide to forecast, not only on Fill & Rates", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const selector = 'html[data-theme="light"] .recharts-legend-item-text[style*="60a5fa"]';
  const idx = css.indexOf(selector);
  assert.ok(idx >= 0, "missing app-wide light #60a5fa legend label remap");
  const selectorChunk = css.slice(idx, css.indexOf("{", idx));
  assert.doesNotMatch(selectorChunk, /ops-fill-rates-chart/, "legend remap must not be Fill & Rates-only");
  const legend = css.slice(idx, css.indexOf("}", css.indexOf("{", idx)) + 1);
  assert.match(legend, /color:\s*var\(--forecast-hex\)/);
  assert.match(css, /recharts-legend-item-text\[style\*="96, 165, 250"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="96,165,250"\]/);
  assert.ok(contrastRatio("#60a5fa", "#ffffff") < 4.5, "raw legend blue fails AA on white");
  assert.ok(contrastRatio(LIGHT_HIERARCHY.forecast.hex, "#ffffff") >= 4.5, "forecast legend meets AA on white");
  assert.equal(LIGHT_HIERARCHY.forecast.hex.toLowerCase(), "#0c657c");
  const iconStrokeSel = 'html[data-theme="light"] .recharts-legend-icon[stroke="#60a5fa"]';
  const iconStrokeIdx = css.indexOf(iconStrokeSel);
  assert.ok(iconStrokeIdx >= 0, "missing app-wide light #60a5fa legend icon stroke remap");
  const iconStrokeBlock = css.slice(iconStrokeIdx, css.indexOf("}", iconStrokeIdx) + 1);
  assert.match(iconStrokeBlock, /--forecast-hex/);
  assert.doesNotMatch(iconStrokeBlock, /fill:/);
  const iconFillSel = 'html[data-theme="light"] .recharts-legend-icon[fill="#60a5fa"]';
  const iconFillIdx = css.indexOf(iconFillSel);
  assert.ok(iconFillIdx >= 0, "missing app-wide light #60a5fa legend icon fill remap");
  const iconFillBlock = css.slice(iconFillIdx, css.indexOf("}", iconFillIdx) + 1);
  assert.match(iconFillBlock, /--forecast-hex/);
  assert.doesNotMatch(iconFillBlock, /stroke:/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*\.recharts-legend-item-text\[style\*=.60a5fa/);
});

function hexRgbParts(hex: string) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return { spaced: r + ", " + g + ", " + b, compact: r + "," + g + "," + b };
}

function cssHasLightRemap(css: string, from: string, toToken: string, extras?: { alpha8?: boolean }) {
  const lower = from.toLowerCase();
  const upper = from.toUpperCase();
  const bare = lower.replace("#", "");
  const rgb = hexRgbParts(from);
  assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[stroke="' + lower + '"\\]'));
  assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[stroke="' + upper + '"\\]'));
  assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[fill="' + lower + '"\\]'));
  assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[fill="' + upper + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-item-text\\[style\\*="' + bare + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-item-text\\[style\\*="' + bare.toUpperCase() + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-item-text\\[style\\*="' + rgb.spaced + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-item-text\\[style\\*="' + rgb.compact + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-icon\\[stroke="' + lower + '"\\]'));
  assert.match(css, new RegExp('recharts-legend-icon\\[fill="' + lower + '"\\]'));
  const strokeSel = 'html[data-theme="light"] [stroke="' + lower + '"]';
  const strokeIdx = css.indexOf(strokeSel);
  assert.ok(strokeIdx >= 0, "missing " + strokeSel);
  const strokeBlock = css.slice(strokeIdx, css.indexOf("}", strokeIdx) + 1);
  assert.match(strokeBlock, new RegExp(toToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(css, new RegExp('html\\[data-theme="dark"\\][^{]*' + bare, "i"));
  if (extras && extras.alpha8) {
    assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[fill="#' + bare + '55"\\]'));
    assert.match(css, new RegExp('html\\[data-theme="light"\\] \\[fill="#' + bare.toUpperCase() + '55"\\]'));
  }
}

function hexToLab(hex: string) {
  const rgb = hexRgbParts(hex);
  const parts = rgb.compact.split(",");
  function lin(v: number) {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }
  const r = lin(Number(parts[0]));
  const g = lin(Number(parts[1]));
  const b = lin(Number(parts[2]));
  const x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  const z = r * 0.0193339 + g * 0.119192 + b * 0.9503041;
  function f(t: number) {
    return t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29;
  }
  const fx = f(x / 0.95047);
  const fy = f(y / 1);
  const fz = f(z / 1.08883);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

function deltaE2000(hex1: string, hex2: string) {
  const lab1 = hexToLab(hex1);
  const lab2 = hexToLab(hex2);
  const C1 = Math.hypot(lab1.a, lab1.b);
  const C2 = Math.hypot(lab2.a, lab2.b);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))));
  const a1p = (1 + G) * lab1.a;
  const a2p = (1 + G) * lab2.a;
  const C1p = Math.hypot(a1p, lab1.b);
  const C2p = Math.hypot(a2p, lab2.b);
  function hue(ap: number, bp: number) {
    const h = (Math.atan2(bp, ap) * 180) / Math.PI;
    return h < 0 ? h + 360 : h;
  }
  const h1p = hue(a1p, lab1.b);
  const h2p = hue(a2p, lab2.b);
  const dLp = lab2.L - lab1.L;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const dh = h2p - h1p;
    dhp = Math.abs(dh) <= 180 ? dh : dh > 180 ? dh - 360 : dh + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(((dhp / 2) * Math.PI) / 180);
  const Lbarp = (lab1.L + lab2.L) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let Hbarp = 0;
  if (C1p * C2p === 0) Hbarp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) Hbarp = (h1p + h2p) / 2;
  else Hbarp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  const T =
    1 -
    0.17 * Math.cos(((Hbarp - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * Hbarp * Math.PI) / 180) +
    0.32 * Math.cos(((3 * Hbarp + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * Hbarp - 63) * Math.PI) / 180);
  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(Math.pow(Cbarp, 7) / (Math.pow(Cbarp, 7) + Math.pow(25, 7)));
  const Sl = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin((2 * dTheta * Math.PI) / 180) * Rc;
  return Math.sqrt(
    Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh)
  );
}

test("light chart colour map meets 3:1 graphics and 4.5:1 text; dark series stay put", function () {
  const card = "#ffffff";
  const page = "#f3f6fa";
  assert.equal(LIGHT_THEME_TOKENS.card, card);
  assert.equal(LIGHT_THEME_TOKENS.dark, page);
  assert.equal(Number(contrastRatio("#93c5fd", card).toFixed(2)), 1.8);
  assert.ok(contrastRatio("#93c5fd", card) < 3, "raw #93c5fd fails graphical 3:1");
  assert.equal(Number(contrastRatio("#3b82f6", card).toFixed(2)), 3.68);
  assert.ok(contrastRatio("#3b82f6", card) < 4.5, "raw #3b82f6 fails AA text");
  assert.ok(contrastRatio("#3b82f6", card) >= 3, "raw #3b82f6 already meets graphics 3:1");
  assert.equal(Number(contrastRatio("#7dd3fc", card).toFixed(2)), 1.67);
  assert.equal(Number(contrastRatio("#7dd3fc", page).toFixed(2)), 1.54);
  assert.ok(contrastRatio("#7dd3fc", card) < 3, "raw #7dd3fc fails graphical 3:1 on card");
  assert.ok(contrastRatio("#7dd3fc", page) < 3, "raw #7dd3fc fails graphical 3:1 on page");
  assert.equal(Number(contrastRatio("#f97316", card).toFixed(2)), 2.8);
  assert.equal(Number(contrastRatio("#f97316", page).toFixed(2)), 2.59);
  assert.ok(contrastRatio("#f97316", card) < 3, "raw #f97316 fails graphical 3:1 on card");
  assert.equal(Number(contrastRatio("#14b8a6", card).toFixed(2)), 2.49);
  assert.equal(Number(contrastRatio("#14b8a6", page).toFixed(2)), 2.3);
  assert.ok(contrastRatio("#14b8a6", card) < 3, "raw #14b8a6 fails graphical 3:1 on card");
  assert.equal(Number(contrastRatio("#f59e0b", card).toFixed(2)), 2.15);
  assert.equal(Number(contrastRatio("#f59e0b", page).toFixed(2)), 1.98);
  assert.ok(contrastRatio("#f59e0b", card) < 3, "raw #f59e0b fails graphical 3:1 on card");

  const byFrom: Record<string, (typeof LIGHT_CHART_SERIES_REMAP)[number]> = {};
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    byFrom[LIGHT_CHART_SERIES_REMAP[i].from] = LIGHT_CHART_SERIES_REMAP[i];
  }
  assert.equal(byFrom["#93c5fd"].to, "#0369a1");
  assert.equal(byFrom["#3b82f6"].to, "#0369a1");
  assert.equal(byFrom["#c4a574"].to, "#b45309");
  assert.equal(byFrom["#a78bfa"].to, "#6d28d9");
  assert.equal(byFrom["#22c55e"].to, "#15803d");
  assert.equal(byFrom["#7dd3fc"].to, "#0369a1");
  assert.equal(byFrom["#7dd3fc"].cssVar, "--chart-4");
  assert.equal(byFrom["#f97316"].to, "#b45309");
  assert.equal(byFrom["#f97316"].cssVar, "--chart-3");
  assert.equal(byFrom["#14b8a6"].to, "#0f766e");
  assert.equal(byFrom["#14b8a6"].cssVar, "--m-accent-2-hex");
  assert.equal(byFrom["#f59e0b"].to, "#b45309");
  assert.equal(byFrom["#f59e0b"].cssVar, "--chart-3");

  const lightTargets: Record<string, string> = {};
  const alpha8From: Record<string, boolean> = {
    "#7dd3fc": true,
    "#f97316": true,
    "#14b8a6": true,
    "#f59e0b": true,
  };
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    const row = LIGHT_CHART_SERIES_REMAP[i];
    const onWhite = contrastRatio(row.to, card);
    const onCard = contrastRatio(row.to, LIGHT_THEME_TOKENS.card);
    const onPage = contrastRatio(row.to, page);
    assert.ok(onWhite >= row.minGraphics, row.label + " graphics " + onWhite.toFixed(2));
    assert.ok(onWhite >= row.minText, row.label + " text " + onWhite.toFixed(2));
    assert.ok(onCard >= row.minGraphics, row.label + " graphics on card");
    assert.ok(onCard >= row.minText, row.label + " text on card");
    assert.ok(onPage >= row.minGraphics, row.label + " graphics on page " + onPage.toFixed(2));
    assert.ok(onPage >= row.minText, row.label + " text on page " + onPage.toFixed(2));
    lightTargets[row.label] = row.to.toLowerCase();
  }
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_THEME_TOKENS.accent2.toLowerCase());
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Warehouse Committed"], lightTargets["Warehouse Fill %"]);
  assert.notEqual(lightTargets["Warehouse Committed"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Gross Margin % / Late"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Gross Margin % / Late"], lightTargets["Working Capital MoM / operating / On Time / GMROI"]);
  assert.notEqual(lightTargets["Writers / backorder bars / Received / Prior-year Return-Voided"], LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual(lightTargets["Ending cash"], lightTargets["Investing"]);
  assert.notEqual(lightTargets["Ending cash"], lightTargets["Working Capital MoM / operating / On Time / GMROI"]);
  assert.equal(lightTargets["Quick Ratio / GMROI Variable / Budget Actual"], lightTargets["Investing"]);

  const neighbors: { chart: string; a: string; b: string }[] = [
    { chart: "Received vs Ordered / Return-Voided YoY", a: "#0369a1", b: "#0b57d0" },
    { chart: "Quick Ratio", a: "#b45309", b: "#0369a1" },
    { chart: "Quick Ratio", a: "#b45309", b: "#3a4f66" },
    { chart: "Ratio trend", a: "#b45309", b: "#0b57d0" },
    { chart: "Ratio trend", a: "#b45309", b: "#15803d" },
    { chart: "Budget Actual vs Budget", a: "#b45309", b: "#0c657c" },
    { chart: "GMROI Variable vs Uniform", a: "#b45309", b: "#15803d" },
    { chart: "Monthly cash ending vs operations", a: "#0f766e", b: "#0369a1" },
    { chart: "Monthly cash ending vs investing", a: "#0f766e", b: "#b45309" },
    { chart: "Monthly cash ending vs financing", a: "#0f766e", b: "#a855f7" },
    { chart: "Monthly cash investing vs operations", a: "#b45309", b: "#0369a1" },
    { chart: "Monthly cash investing vs financing", a: "#b45309", b: "#a855f7" },
    { chart: "Monthly cash ending vs net change", a: "#0f766e", b: "#15803d" },
    { chart: "Margin leak Freight vs Discount", a: "#b45309", b: "#fbbf24" },
    { chart: "Margin leak Freight vs Cost", a: "#b45309", b: "#fb7185" },
    { chart: "AR Paid Non-Discounted vs Discounted", a: LIGHT_AR_PAID_ON_TIME_STROKES.nonDiscounted, b: LIGHT_AR_PAID_ON_TIME_STROKES.discounted },
  ];
  assert.ok(deltaE2000("#ffffff", "#000000") > 90, "ΔE00 sanity");
  for (let i = 0; i < neighbors.length; i++) {
    const pair = neighbors[i];
    const dE = deltaE2000(pair.a, pair.b);
    assert.ok(dE >= 10, pair.chart + " ΔE00 " + dE.toFixed(2));
  }

  for (let i = 0; i < LIGHT_CHART_LEGEND_REMAP.length; i++) {
    const row = LIGHT_CHART_LEGEND_REMAP[i];
    const onWhite = contrastRatio(row.to, card);
    const onPage = contrastRatio(row.to, page);
    assert.ok(onWhite >= row.minText, row.label + " legend " + onWhite.toFixed(2));
    assert.ok(onPage >= row.minText, row.label + " legend on page " + onPage.toFixed(2));
  }

  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    const row = LIGHT_CHART_SERIES_REMAP[i];
    cssHasLightRemap(css, row.from, row.cssVar || row.to, { alpha8: Boolean(alpha8From[row.from]) });
  }
  assert.match(css, /recharts-legend-item-text\[style\*="c2185b"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="C2185B"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="9e8fb8"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="9E8FB8"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="60A5FA"\]/);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#60A5FA"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="rgba\(59,130,246,0\.35\)"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="rgba\(194,24,91,0\.28\)"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="rgba\(194, 24, 91, 0\.28\)"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#c2185b47"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="#C2185B47"\]/);
  const arFillIdx = css.indexOf('html[data-theme="light"] [fill="rgba(194,24,91,0.28)"]');
  assert.ok(arFillIdx >= 0, "missing AR Paid Non-Discounted area fill remap");
  const arFillBlock = css.slice(arFillIdx, css.indexOf("}", arFillIdx) + 1);
  assert.match(arFillBlock, /--m-accent/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \.recharts-legend-item-text \[data-series="fillPct"\]/);
  assert.match(css, /html\[data-theme="light"\] \.ops-fill-rates-chart \.recharts-legend-item-text \[data-series="bo"\]/);
  const fillIcon = css.indexOf('html[data-theme="light"] .ops-fill-rates-chart .recharts-legend-icon[stroke="#60a5fa"]');
  const genericIcon = css.indexOf('html[data-theme="light"] .recharts-legend-icon[stroke="#60a5fa"]');
  assert.ok(genericIcon >= 0 && fillIcon > genericIcon, "Fill & Rates icon remap must follow the generic icon rule");
  const fillIconBlock = css.slice(fillIcon, css.indexOf("}", fillIcon) + 1);
  assert.match(fillIconBlock, /--m-accent-2-hex/);
  const fillLabel = css.slice(
    css.indexOf('html[data-theme="light"] .ops-fill-rates-chart .recharts-legend-item-text [data-series="fillPct"]')
  );
  assert.match(fillLabel.slice(0, fillLabel.indexOf("}") + 1), /--m-accent-2-hex/);
  const boLabel = css.slice(
    css.indexOf('html[data-theme="light"] .ops-fill-rates-chart .recharts-legend-item-text [data-series="bo"]')
  );
  assert.match(boLabel.slice(0, boLabel.indexOf("}") + 1), /--m-accent-hex/);

  assert.deepEqual(DARK_THEME_TOKENS, {
    dark: "#0a1018",
    sidebar: "#070c12",
    card: "#121a28",
    border: "#1e3348",
    text: "#ffffff",
    muted: "#8aa8c4",
    accent: "#1E90FF",
    onAccent: "#ffffff",
    accent2: "#00D4C8",
  });
  const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf('html[data-theme="dark"]'));
  assert.match(rootBlock, /--m-accent-hex: #1E90FF;/);
  assert.match(rootBlock, /--chart-3: #5ea8ba;/);
  assert.match(rootBlock, /--chart-4: #3b82f6;/);
  assert.match(rootBlock, /--chart-5: #22c55e;/);
  assert.doesNotMatch(rootBlock, /#7dd3fc|#f97316|#14b8a6|#f59e0b/i);
  assert.equal(HIERARCHY_DEFAULTS.forecast.hex, "#5ea8ba");
  assert.equal(HIERARCHY_DEFAULTS["alert-critical"].hex, "#f87171");
  assert.ok(contrastRatio("#60a5fa", DARK_THEME_TOKENS.card) >= 4.5);
  assert.ok(contrastRatio("#93c5fd", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#3b82f6", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#7dd3fc", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#f97316", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#14b8a6", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#f59e0b", DARK_THEME_TOKENS.card) >= 3);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#93c5fd/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#3b82f6/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#c4a574/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#a78bfa/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#22c55e/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#6d28d9/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#7dd3fc/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#f97316/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#14b8a6/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#f59e0b/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*194,24,91,0\.28/);
  assert.match(css, /html\[data-theme="dark"\] \.ops-fill-rates-chart \.recharts-legend-item-text \[data-series="fillPct"\]/);
  const darkFill = css.slice(
    css.indexOf('html[data-theme="dark"] .ops-fill-rates-chart .recharts-legend-item-text [data-series="fillPct"]')
  );
  assert.match(darkFill.slice(0, darkFill.indexOf("}") + 1), /#60a5fa/);

  const charts = readFileSync(join(process.cwd(), "app/components/OpsOverviewCharts.tsx"), "utf8");
  const writers = readFileSync(join(process.cwd(), "app/operations-dash/writers/page.tsx"), "utf8");
  const warehouse = readFileSync(join(process.cwd(), "app/operations-dash/warehouse/page.tsx"), "utf8");
  const glOverview = readFileSync(join(process.cwd(), "app/gl-dash/overview/page.tsx"), "utf8");
  const glRatios = readFileSync(join(process.cwd(), "app/gl-dash/ratios/page.tsx"), "utf8");
  const cashFlow = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/page.tsx"), "utf8");
  const paid = readFileSync(join(process.cwd(), "app/ar-ap-dash/paid/page.tsx"), "utf8");
  const gmroi = readFileSync(join(process.cwd(), "app/components/GmroiCharts.tsx"), "utf8");
  const budgets = readFileSync(join(process.cwd(), "app/gl-dash/budgets/dashboard/page.tsx"), "utf8");
  const purchasing = readFileSync(join(process.cwd(), "app/purchasing-dash/overview/page.tsx"), "utf8");
  const returnsOverview = readFileSync(join(process.cwd(), "app/returns-dash/overview/page.tsx"), "utf8");
  const voided = readFileSync(join(process.cwd(), "app/invoice-dash/voided/page.tsx"), "utf8");
  assert.match(charts, /stroke="#93c5fd"/);
  assert.match(charts, /fill="#93c5fd55"/);
  assert.match(writers, /stroke="#93c5fd"/);
  assert.match(writers, /name="Lines" stroke="#c2185b"/);
  assert.match(writers, /fill="#7dd3fc"/);
  assert.match(warehouse, /fill="#a78bfa"/);
  assert.match(warehouse, /fill="#22c55e"/);
  assert.match(warehouse, /fill="#c2185b"/);
  assert.match(glOverview, /stroke="#3b82f6"/);
  assert.match(glOverview, /name="Budget \/ Future" stroke="#9e8fb8"/);
  assert.match(glOverview, /stroke="#f97316"/);
  assert.match(glRatios, /name="Gross Margin %" stroke="#c4a574"/);
  assert.match(glRatios, /stroke="#f97316"/);
  assert.match(gmroi, /VAR_FILL = "#f97316"/);
  assert.match(gmroi, /HIGH_FILL = "#22c55e"/);
  assert.match(budgets, /fill="#f97316"/);
  assert.match(purchasing, /fill="#7dd3fc"/);
  assert.match(returnsOverview, /fill="#7dd3fc"/);
  assert.match(voided, /fill="#7dd3fc"/);
  assert.match(paid, /fill="rgba\(194,24,91,0\.28\)"/);
  assert.match(paid, /stroke="#c2185b"/);
  assert.match(paid, /className="ar-paid-on-time-chart h-64"/);
  assert.match(paid, /<Legend \/>/);
  assert.match(cashFlow, /cash: "var\(--cf-cash, #14b8a6\)"/);
  assert.match(cashFlow, /investing: "var\(--cf-investing, #f59e0b\)"/);
  assert.match(cashFlow, /stroke="#14b8a6" style=\{\{ stroke: COLORS\.cash \}\}/);
  assert.match(cashFlow, /stroke="#f59e0b" style=\{\{ stroke: COLORS\.investing \}\}/);
  assert.doesNotMatch(cashFlow, /\bstroke=\{COLORS\.(cash|investing)\}/);
  assert.match(cashFlow, /operating: "#3b82f6"/);
  assert.match(cashFlow, /in: "#22c55e"/);
  assert.match(cashFlow, /out: "#ef4444"/);
  assert.match(cashFlow, /dataKey="net" name="Net change" fill=\{COLORS\.in\}/);
  assert.match(cashFlow, /fill=\{row\.net >= 0 \? COLORS\.in : COLORS\.out\}/);
  assert.doesNotMatch(cashFlow, /dataKey="fill"/);
  assert.doesNotMatch(gmroi, /dataKey="fill"/);
});

function hexToRgb(hex: string) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function blendHexOver(fgHex: string, bgHex: string, alpha: number) {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  function byte(n: number) {
    const h = Math.max(0, Math.min(255, Math.round(n))).toString(16);
    return h.length === 1 ? "0" + h : h;
  }
  return (
    "#" +
    byte(alpha * fg.r + (1 - alpha) * bg.r) +
    byte(alpha * fg.g + (1 - alpha) * bg.g) +
    byte(alpha * fg.b + (1 - alpha) * bg.b)
  );
}

test("light cash-flow HTML chrome uses #595 tokens; AR stroke identifies the series; dark chrome stays put", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const cashFlow = readFileSync(join(process.cwd(), "app/gl-dash/cash-flow/page.tsx"), "utf8");
  const paid = readFileSync(join(process.cwd(), "app/ar-ap-dash/paid/page.tsx"), "utf8");
  const card = LIGHT_THEME_TOKENS.card;
  const page = LIGHT_THEME_TOKENS.dark;
  const cashRemap = LIGHT_CHART_SERIES_REMAP.find(function (row) {
    return row.from === "#14b8a6";
  });
  const investRemap = LIGHT_CHART_SERIES_REMAP.find(function (row) {
    return row.from === "#f59e0b";
  });
  assert.ok(cashRemap, "Ending cash remap from #595");
  assert.ok(investRemap, "Investing remap from #595");
  assert.equal(cashRemap && cashRemap.cssVar, "--m-accent-2-hex");
  assert.equal(investRemap && investRemap.cssVar, "--chart-3");

  const lightBlock = css.slice(css.indexOf('html[data-theme="light"] {'), css.indexOf("\nhtml {", css.indexOf('html[data-theme="light"] {')));
  assert.match(lightBlock, /--cf-cash:\s*var\(--m-accent-2-hex\)/);
  assert.match(lightBlock, /--cf-investing:\s*var\(--chart-3\)/);
  const cashVar = "var(--cf-cash, #14b8a6)";
  const investVar = "var(--cf-investing, #f59e0b)";
  assert.match(cashFlow, /const CASH_FLOW_CHROME = \{/);
  assert.doesNotMatch(cashFlow, /export const CASH_FLOW_CHROME/);
  assert.match(cashFlow, new RegExp(cashVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(cashFlow, new RegExp(investVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const cashHtml = renderToStaticMarkup(
    createElement("div", {
      style: {
        background: cashVar,
        borderTopColor: cashVar,
        color: cashVar,
      },
    })
  );
  const investHtml = renderToStaticMarkup(
    createElement("div", {
      style: {
        background: investVar,
        borderTopColor: investVar,
        color: investVar,
      },
    })
  );
  assert.match(cashHtml, /var\(--cf-cash, #14b8a6\)/);
  assert.match(investHtml, /var\(--cf-investing, #f59e0b\)/);
  assert.doesNotMatch(cashHtml, /rgb\(20,\s*184,\s*166\)/);
  assert.doesNotMatch(investHtml, /rgb\(245,\s*158,\s*11\)/);

  assert.doesNotMatch(cashFlow, /\b(?:stroke|fill)=\{COLORS\.(cash|investing)\}/);
  assert.doesNotMatch(cashFlow, /\b(?:stroke|fill)=\{CASH_FLOW_CHROME\./);
  assert.doesNotMatch(cashFlow, /\b(?:stroke|fill)=\{[^}]*var\(/);
  assert.match(cashFlow, /stroke="#14b8a6" style=\{\{ stroke: COLORS\.cash \}\}/);
  assert.match(cashFlow, /stroke="#f59e0b" style=\{\{ stroke: COLORS\.investing \}\}/);
  const cashSvg = renderToStaticMarkup(
    createElement("svg", null, createElement("path", { stroke: "#14b8a6", style: { stroke: cashVar } }))
  );
  const investSvg = renderToStaticMarkup(
    createElement("svg", null, createElement("path", { stroke: "#f59e0b", style: { stroke: investVar } }))
  );
  assert.match(cashSvg, /stroke="#14b8a6"/);
  assert.match(investSvg, /stroke="#f59e0b"/);
  assert.doesNotMatch(cashSvg, /\bstroke="var\(/);
  assert.doesNotMatch(investSvg, /\bstroke="var\(/);
  assert.match(cashSvg, /style="[^"]*stroke:\s*var\(--cf-cash, #14b8a6\)/);
  assert.match(investSvg, /style="[^"]*stroke:\s*var\(--cf-investing, #f59e0b\)/);

  // Fill is decorative: the live Light stroke (--m-accent-hex) carries series identity.
  // Do not require fill-vs-surface 3:1. Alpha is the largest two-decimal that keeps
  // stroke vs wash >= 3:1 on the card for every scheme, floored at the original 0.28.
  const arFillIdx = css.indexOf('html[data-theme="light"] [fill="rgba(194,24,91,0.28)"]');
  const arFillBlock = css.slice(arFillIdx, css.indexOf("}", arFillIdx) + 1);
  const washAlphaMatch = arFillBlock.match(/fill:\s*rgb\(var\(--m-accent\)\s*\/\s*(0\.\d+)\)/);
  assert.ok(washAlphaMatch, "missing Light AR wash alpha");
  const washAlpha = Number(washAlphaMatch && washAlphaMatch[1]);
  let worstTooHighId = "";
  let worstTooHighRatio = Infinity;
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const scheme = COLOR_SCHEMES[i];
    const stroke = lightTokensForScheme(scheme.tokens).accent;
    const wash = blendHexOver(stroke, card, washAlpha);
    const washPage = blendHexOver(stroke, page, washAlpha);
    assert.ok(contrastRatio(stroke, card) >= 3, scheme.id + " stroke vs card");
    assert.ok(contrastRatio(stroke, page) >= 3, scheme.id + " stroke vs page");
    assert.ok(
      contrastRatio(stroke, wash) >= 3,
      scheme.id +
        " stroke vs wash on card " +
        wash +
        " " +
        contrastRatio(stroke, wash).toFixed(4) +
        " / page " +
        washPage +
        " " +
        contrastRatio(stroke, washPage).toFixed(4)
    );
    const tooHigh = contrastRatio(stroke, blendHexOver(stroke, card, 0.4));
    if (tooHigh < worstTooHighRatio) {
      worstTooHighRatio = tooHigh;
      worstTooHighId = scheme.id;
    }
  }
  assert.equal(washAlpha, 0.28);
  const classicTeal = COLOR_SCHEMES.find(function (row) {
    return row.id === "classic-teal";
  });
  assert.ok(classicTeal, "classic-teal scheme");
  assert.equal(lightTokensForScheme(classicTeal.tokens).accent.toLowerCase(), "#1875cf");
  assert.ok(
    worstTooHighRatio < 3,
    "0.40 wash must fail worst scheme (got " + worstTooHighId + " " + worstTooHighRatio.toFixed(4) + ")"
  );
  assert.equal(worstTooHighId, "classic-teal");

  assert.match(cashFlow, /cash: "var\(--cf-cash, #14b8a6\)"/);
  assert.match(cashFlow, /investing: "var\(--cf-investing, #f59e0b\)"/);
  assert.match(cashFlow, /background: fill/);
  assert.match(cashFlow, /borderTopColor: color/);
  assert.match(cashFlow, /style=\{\{ color: valueColor \}\}/);
  assert.match(paid, /fill="rgba\(194,24,91,0\.28\)"/);
  assert.match(paid, /stroke="#c2185b"/);
  assert.match(paid, /className="ar-paid-on-time-chart h-64"/);
  assert.match(paid, /<Legend \/>/);

  assert.deepEqual(DARK_THEME_TOKENS, {
    dark: "#0a1018",
    sidebar: "#070c12",
    card: "#121a28",
    border: "#1e3348",
    text: "#ffffff",
    muted: "#8aa8c4",
    accent: "#1E90FF",
    onAccent: "#ffffff",
    accent2: "#00D4C8",
  });
  const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf('html[data-theme="dark"]'));
  assert.match(rootBlock, /--m-accent-2-hex: #00D4C8;/);
  assert.match(rootBlock, /--chart-3: #5ea8ba;/);
  assert.match(rootBlock, /--m-accent-hex: #1E90FF;/);
  assert.doesNotMatch(rootBlock, /--cf-cash|--cf-investing/);
  assert.doesNotMatch(rootBlock, /#14b8a6|#f59e0b/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*--cf-cash/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*--cf-investing/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#14b8a6/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#f59e0b/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*0\.40/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*0\.65/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*194,24,91,0\.28/);
});

test("Light Paid on Time strokes are ≥3:1 apart; grid is ≥3:1 on the card; Dark stroke remaps stay Dark-only", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const paid = readFileSync(join(process.cwd(), "app/ar-ap-dash/paid/page.tsx"), "utf8");
  const card = LIGHT_THEME_TOKENS.card;
  const disc = LIGHT_AR_PAID_ON_TIME_STROKES.discounted;
  const nondisc = LIGHT_AR_PAID_ON_TIME_STROKES.nonDiscounted;
  assert.equal(disc.toLowerCase(), "#3b82f6");
  assert.equal(nondisc.toLowerCase(), LIGHT_THEME_TOKENS.text.toLowerCase());
  assert.equal(Number(contrastRatio("#0b57d0", "#0369a1").toFixed(2)), 1.08);
  assert.ok(contrastRatio("#0b57d0", "#0369a1") < 3, "legacy Light paid pair fails 3:1");
  const pair = contrastRatio(disc, nondisc);
  assert.ok(pair >= 3, "Light paid strokes " + disc + " vs " + nondisc + " " + pair.toFixed(3));
  assert.ok(contrastRatio(disc, card) >= 3, "Discounted vs card " + contrastRatio(disc, card).toFixed(3));
  assert.ok(contrastRatio(nondisc, card) >= 3, "Non-Discounted vs card " + contrastRatio(nondisc, card).toFixed(3));
  assert.ok(contrastRatio(nondisc, card) >= 4.5, "Non-Discounted legend text");
  assert.ok(contrastRatio("#0369a1", card) >= 4.5, "Discounted legend text stays --chart-4");

  assert.equal(LIGHT_CHART_GRID_HEX.toLowerCase(), "#7a8ea6");
  assert.ok(contrastRatio("#8ea0b5", card) < 3, "legacy Light grid fails 3:1 on card");
  assert.equal(Number(contrastRatio("#8ea0b5", card).toFixed(2)), 2.68);
  const gridOnCard = contrastRatio(LIGHT_CHART_GRID_HEX, card);
  assert.ok(gridOnCard >= 3, "Light grid vs card " + gridOnCard.toFixed(3));
  assert.ok(contrastRatio(LIGHT_CHART_GRID_HEX, LIGHT_THEME_TOKENS.dark) >= 3, "Light grid vs page");

  const lightBlock = css.slice(
    css.indexOf('html[data-theme="light"] {'),
    css.indexOf("\nhtml {", css.indexOf('html[data-theme="light"] {'))
  );
  assert.match(lightBlock, /--chart-grid-hex:\s*#7a8ea6/);
  assert.match(lightBlock, /--ar-paid-disc-stroke:\s*#3b82f6/);
  assert.match(lightBlock, /--ar-paid-nondisc-stroke:\s*var\(--m-text-hex\)/);
  assert.doesNotMatch(lightBlock, /--m-border-hex:\s*#7a8ea6/);

  assert.match(css, /html\[data-theme="dark"\] \[stroke="#c2185b"\]/);
  assert.match(css, /html\[data-theme="dark"\] \[stroke="#2d2240"\]/);
  assert.doesNotMatch(css, /^\[stroke="#c2185b"\]/m);
  assert.doesNotMatch(css, /^\[stroke="#2d2240"\]/m);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#c2185b"\]/);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#2d2240"\]/);
  const lightC218Idx = css.indexOf('html[data-theme="light"] [stroke="#c2185b"]');
  assert.ok(lightC218Idx >= 0, "missing Light #c2185b stroke remap");
  const lightC218Block = css.slice(lightC218Idx, css.indexOf("}", lightC218Idx) + 1);
  assert.match(lightC218Block, /stroke:\s*var\(--m-accent-hex\)/);
  const lightAccent = lightBlock.match(/--m-accent-hex:\s*(#[0-9a-fA-F]+)/);
  assert.ok(lightAccent, "Light --m-accent-hex missing");
  assert.equal(lightAccent[1].toLowerCase(), LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.equal(LIGHT_THEME_TOKENS.accent.toLowerCase(), "#0b57d0");
  const lightGridIdx = css.indexOf('html[data-theme="light"] [stroke="#2d2240"]');
  assert.ok(lightGridIdx >= 0, "missing Light grid remap");
  const lightGridBlock = css.slice(lightGridIdx, css.indexOf("}", lightGridIdx) + 1);
  assert.match(lightGridBlock, /--chart-grid-hex/);
  assert.doesNotMatch(lightGridBlock, /--m-border-hex/);

  assert.match(css, /html\[data-theme="light"\] \.ar-paid-on-time-chart \[stroke="#c2185b"\]/);
  assert.match(css, /html\[data-theme="light"\] \.ar-paid-on-time-chart \[stroke="#3b82f6"\]/);
  const paidNondiscIdx = css.indexOf('html[data-theme="light"] .ar-paid-on-time-chart [stroke="#c2185b"]');
  const paidNondiscBlock = css.slice(paidNondiscIdx, css.indexOf("}", paidNondiscIdx) + 1);
  assert.match(paidNondiscBlock, /--ar-paid-nondisc-stroke/);
  const paidDiscIdx = css.indexOf('html[data-theme="light"] .ar-paid-on-time-chart [stroke="#3b82f6"]');
  const paidDiscBlock = css.slice(paidDiscIdx, css.indexOf("}", paidDiscIdx) + 1);
  assert.match(paidDiscBlock, /--ar-paid-disc-stroke/);
  assert.match(css, /html\[data-theme="light"\] \.ar-paid-on-time-chart \.recharts-legend-item-text\[style\*="c2185b"\]/);
  assert.match(css, /html\[data-theme="light"\] \.ar-paid-on-time-chart \.recharts-legend-item-text\[style\*="3b82f6"\]/);

  assert.match(paid, /className="ar-paid-on-time-chart h-64"/);
  assert.match(paid, /<Legend \/>/);
  assert.match(paid, /stroke="#3b82f6"/);
  assert.match(paid, /stroke="#c2185b"/);
  assert.match(paid, /<CartesianGrid stroke="#2d2240"/);
  assert.doesNotMatch(paid, /\bstroke="var\(/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*--ar-paid/);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#7a8ea6/);
  const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf('html[data-theme="dark"]'));
  assert.doesNotMatch(rootBlock, /--ar-paid-disc-stroke|--ar-paid-nondisc-stroke|--chart-grid-hex:\s*#7a8ea6/);
  assert.match(rootBlock, /--chart-grid-hex: var\(--m-border-hex\)/);
});

test("Light #c2185b series stroke remaps to main accent; Paid on Time override stays more specific", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const lightBlock = css.slice(
    css.indexOf('html[data-theme="light"] {'),
    css.indexOf("\nhtml {", css.indexOf('html[data-theme="light"] {'))
  );
  const accent = (lightBlock.match(/--m-accent-hex:\s*(#[0-9a-fA-F]+)/) || [])[1];
  assert.equal(String(accent).toLowerCase(), LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.equal(LIGHT_THEME_TOKENS.accent.toLowerCase(), "#0b57d0");
  const genericIdx = css.indexOf('html[data-theme="light"] [stroke="#c2185b"]');
  const paidIdx = css.indexOf('html[data-theme="light"] .ar-paid-on-time-chart [stroke="#c2185b"]');
  assert.ok(genericIdx >= 0, "missing Light generic #c2185b stroke remap");
  assert.ok(paidIdx >= 0, "missing Paid on Time #c2185b override");
  const generic = css.slice(genericIdx, css.indexOf("}", genericIdx) + 1);
  const paid = css.slice(paidIdx, css.indexOf("}", paidIdx) + 1);
  assert.match(generic, /stroke:\s*var\(--m-accent-hex\)/);
  assert.match(paid, /stroke:\s*var\(--ar-paid-nondisc-stroke\)/);
  assert.doesNotMatch(generic, /ar-paid-nondisc-stroke/);
  const writers = readFileSync(join(process.cwd(), "app/operations-dash/writers/page.tsx"), "utf8");
  assert.match(writers, /name="Lines" stroke="#c2185b"/);
  assert.doesNotMatch(writers, /ar-paid-on-time-chart/);
});

test("appearance stays client-only — no schema, NTE, or env writes", function () {
  const appear = readFileSync(join(process.cwd(), "app/lib/theme/appearance.ts"), "utf8");
  assert.doesNotMatch(appear, /NTE_/);
  assert.doesNotMatch(appear, /process\.env/);
  assert.doesNotMatch(appear, /CREATE TABLE|ALTER TABLE|user_theme_preferences/);
  const apply = readFileSync(join(process.cwd(), "app/lib/theme/apply.ts"), "utf8");
  assert.doesNotMatch(apply, /NTE_/);
  const themes = readFileSync(join(process.cwd(), "app/settings/themes/page.tsx"), "utf8");
  const auth = readFileSync(join(process.cwd(), "app/components/SidebarAuth.tsx"), "utf8");
  assert.match(themes, /setAppearance\("light"\)/);
  assert.match(themes, /name="Light"/);
  assert.doesNotMatch(themes, /ThemeToggle/);
  assert.doesNotMatch(themes, /role="switch"/);
  assert.doesNotMatch(auth, /ThemeToggle/);
  assert.doesNotMatch(auth, /setAppearance/);
  const table = readFileSync(join(process.cwd(), "app/components/DataTable.tsx"), "utf8");
  const bars = readFileSync(join(process.cwd(), "app/components/charts/CategoryBarChart.tsx"), "utf8");
  const gmroi = readFileSync(join(process.cwd(), "app/components/GmroiCharts.tsx"), "utf8");
  const editor = readFileSync(join(process.cwd(), "app/crm/opportunities/OpportunityEditor.tsx"), "utf8");
  const opps = readFileSync(join(process.cwd(), "app/components/crm/AccountOpportunitiesSection.tsx"), "utf8");
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const spark = readFileSync(join(process.cwd(), "app/components/ScoreTrend.tsx"), "utf8");
  assert.match(table, /text-m-text\/90/);
  assert.match(table, /hover:bg-white\/\[0\.03\]/);
  assert.doesNotMatch(css, /\.ui-badge\s*\{/);
  assert.doesNotMatch(css, /\.ui-modal-backdrop/);
  assert.doesNotMatch(spark, /stroke="var\(--/);
  assert.doesNotMatch(spark, /fill="var\(--/);
  assert.match(spark, /#c2185b/);
  assert.match(spark, /#2d2240/);
  assert.match(bars, /rgba\(194,24,91,0\.12\)/);
  assert.match(bars, /#9e8fb8/);
  assert.match(gmroi, /rgba\(255,255,255,0\.06\)/);
  assert.match(editor, /text-red-300/);
  assert.match(opps, /text-sm text-white\/90/);
  assert.match(opps, /lg:text-white\/90/);
});
