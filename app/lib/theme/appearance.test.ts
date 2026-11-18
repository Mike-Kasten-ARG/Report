import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  APPEARANCE_BOOTSTRAP_SCRIPT,
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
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
import { LOGIN_GATE_TOKENS } from "./schemes";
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

function cssHasLightRemap(css: string, from: string, toToken: string) {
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
  const strokeIdx = css.indexOf('html[data-theme="light"] [stroke="' + lower + '"]');
  const strokeBlock = css.slice(strokeIdx, css.indexOf("}", strokeIdx) + 1);
  assert.match(strokeBlock, new RegExp(toToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(css, new RegExp('html\\[data-theme="dark"\\][^{]*' + bare, "i"));
}

test("light chart colour map meets 3:1 graphics and 4.5:1 text; dark series stay put", function () {
  assert.equal(Number(contrastRatio("#93c5fd", "#ffffff").toFixed(2)), 1.8);
  assert.ok(contrastRatio("#93c5fd", "#ffffff") < 3, "raw #93c5fd fails graphical 3:1");
  assert.equal(Number(contrastRatio("#3b82f6", "#ffffff").toFixed(2)), 3.68);
  assert.ok(contrastRatio("#3b82f6", "#ffffff") < 4.5, "raw #3b82f6 fails AA text");
  assert.ok(contrastRatio("#3b82f6", "#ffffff") >= 3, "raw #3b82f6 already meets graphics 3:1");

  const byFrom: Record<string, (typeof LIGHT_CHART_SERIES_REMAP)[number]> = {};
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    byFrom[LIGHT_CHART_SERIES_REMAP[i].from] = LIGHT_CHART_SERIES_REMAP[i];
  }
  assert.equal(byFrom["#93c5fd"].to, "#0369a1");
  assert.equal(byFrom["#3b82f6"].to, "#0369a1");
  assert.equal(byFrom["#c4a574"].to, "#b45309");
  assert.equal(byFrom["#a78bfa"].to, "#6d28d9");
  assert.equal(byFrom["#22c55e"].to, "#15803d");

  const lightTargets: Record<string, string> = {};
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    const row = LIGHT_CHART_SERIES_REMAP[i];
    const onWhite = contrastRatio(row.to, "#ffffff");
    const onCard = contrastRatio(row.to, LIGHT_THEME_TOKENS.card);
    assert.ok(onWhite >= row.minGraphics, row.label + " graphics " + onWhite.toFixed(2));
    assert.ok(onWhite >= row.minText, row.label + " text " + onWhite.toFixed(2));
    assert.ok(onCard >= row.minGraphics, row.label + " graphics on card");
    assert.ok(onCard >= row.minText, row.label + " text on card");
    lightTargets[row.label] = row.to.toLowerCase();
  }
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_THEME_TOKENS.accent.toLowerCase());
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_THEME_TOKENS.accent2.toLowerCase());
  assert.notEqual(lightTargets["Invoices / Backorder rate"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Warehouse Committed"], lightTargets["Warehouse Fill %"]);
  assert.notEqual(lightTargets["Warehouse Committed"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Gross Margin % / Late"], LIGHT_HIERARCHY.forecast.hex.toLowerCase());
  assert.notEqual(lightTargets["Gross Margin % / Late"], lightTargets["Working Capital MoM / operating / On Time / GMROI"]);

  for (let i = 0; i < LIGHT_CHART_LEGEND_REMAP.length; i++) {
    const row = LIGHT_CHART_LEGEND_REMAP[i];
    const onWhite = contrastRatio(row.to, "#ffffff");
    assert.ok(onWhite >= row.minText, row.label + " legend " + onWhite.toFixed(2));
  }

  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  for (let i = 0; i < LIGHT_CHART_SERIES_REMAP.length; i++) {
    const row = LIGHT_CHART_SERIES_REMAP[i];
    cssHasLightRemap(css, row.from, row.cssVar || row.to);
  }
  assert.match(css, /recharts-legend-item-text\[style\*="c2185b"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="C2185B"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="9e8fb8"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="9E8FB8"\]/);
  assert.match(css, /recharts-legend-item-text\[style\*="60A5FA"\]/);
  assert.match(css, /html\[data-theme="light"\] \[stroke="#60A5FA"\]/);
  assert.match(css, /html\[data-theme="light"\] \[fill="rgba\(59,130,246,0\.35\)"\]/);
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

  assert.equal(DARK_THEME_TOKENS.accent, "#1E90FF");
  assert.equal(DARK_THEME_TOKENS.card, "#121a28");
  assert.equal(HIERARCHY_DEFAULTS.forecast.hex, "#5ea8ba");
  assert.equal(HIERARCHY_DEFAULTS["alert-critical"].hex, "#f87171");
  assert.ok(contrastRatio("#60a5fa", DARK_THEME_TOKENS.card) >= 4.5);
  assert.ok(contrastRatio("#93c5fd", DARK_THEME_TOKENS.card) >= 3);
  assert.ok(contrastRatio("#3b82f6", DARK_THEME_TOKENS.card) >= 3);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#93c5fd/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#3b82f6/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#c4a574/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#a78bfa/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#22c55e/i);
  assert.doesNotMatch(css, /html\[data-theme="dark"\][^{]*#6d28d9/i);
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
  assert.match(charts, /stroke="#93c5fd"/);
  assert.match(charts, /fill="#93c5fd55"/);
  assert.match(writers, /stroke="#93c5fd"/);
  assert.match(writers, /name="Lines" stroke="#c2185b"/);
  assert.match(warehouse, /fill="#a78bfa"/);
  assert.match(warehouse, /fill="#22c55e"/);
  assert.match(warehouse, /fill="#c2185b"/);
  assert.match(glOverview, /stroke="#3b82f6"/);
  assert.match(glOverview, /name="Budget \/ Future" stroke="#9e8fb8"/);
  assert.match(glRatios, /name="Gross Margin %" stroke="#c4a574"/);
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
