import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUTH_COMPANY_LINE,
  AUTH_SUITE_NAME,
  BRAND_FULL_USES_RASTER,
  BRAND_SLOT_SRC,
  BRAND_SLOTS,
  COLLECTIONS_PRODUCT_NAME,
  CRM_PRODUCT_NAME,
  PRODUCT_ICON_SRC,
  PRODUCT_LOGO_SRC,
  PRODUCT_NAME,
  SUITE_NAME,
} from "./brand";
import { PRODUCTS } from "./products";
import { DEFAULT_THEME_ID, LOGIN_GATE_TOKENS, getColorScheme } from "./theme/schemes";
import { isLoginGatePath } from "./theme/apply";

function hexToRgb(hex: string) {
  const raw = String(hex || "").replace("#", "").trim();
  const n = parseInt(raw, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function channelLum(channel: number) {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function contrastRatio(foreground: string, background: string) {
  const a = hexToRgb(foreground);
  const b = hexToRgb(background);
  const la = 0.2126 * channelLum(a.r) + 0.7152 * channelLum(a.g) + 0.0722 * channelLum(a.b);
  const lb = 0.2126 * channelLum(b.r) + 0.7152 * channelLum(b.g) + 0.0722 * channelLum(b.b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

test("signed-in suite product names are Ask Mike BI / CRM / Collections", function () {
  assert.equal(SUITE_NAME, "Ask Mike AI Suite");
  assert.equal(PRODUCT_NAME, "Ask Mike BI");
  assert.equal(CRM_PRODUCT_NAME, "Ask Mike CRM");
  assert.equal(COLLECTIONS_PRODUCT_NAME, "Ask Mike Collections");
  assert.equal(PRODUCT_LOGO_SRC, "/ask-mike-bi-logo.png");
  assert.equal(PRODUCT_ICON_SRC, "/ask-mike-bi-icon.png");
  assert.equal(PRODUCTS[0].label, "Ask Mike BI");
  assert.equal(PRODUCTS[1].label, "Ask Mike CRM");
  assert.equal(PRODUCTS[2].label, "Ask Mike Collections");
});

test("default theme uses the Ask Mike BI blue/cyan logo palette", function () {
  assert.equal(DEFAULT_THEME_ID, "classic-teal");
  const tokens = getColorScheme(DEFAULT_THEME_ID).tokens;
  assert.equal(tokens.accent.toLowerCase(), "#1e90ff");
  assert.equal(tokens.accent2.toLowerCase(), "#00d4c8");
  assert.equal(tokens.dark.toLowerCase(), "#0a1018");
  assert.equal(getColorScheme("classic-magenta").tokens.accent.toLowerCase(), "#c2185b");
});

test("brand slots cover full, sidebar, favicon, and mono marks", function () {
  assert.equal(BRAND_SLOTS.full, "/brand/full.svg");
  assert.equal(BRAND_SLOTS.fullLight, "/brand/full-light.svg");
  assert.equal(BRAND_SLOTS.sidebar, "/brand/sidebar.svg");
  assert.equal(BRAND_SLOTS.favicon, "/brand/favicon.svg");
  assert.equal(BRAND_SLOTS.mono, "/brand/mono.svg");
  assert.equal(BRAND_SLOT_SRC.sidebar, "/brand/sidebar.svg");
  assert.equal(PRODUCT_LOGO_SRC, "/ask-mike-bi-logo.png");
  assert.equal(PRODUCT_ICON_SRC, "/ask-mike-bi-icon.png");
});

test("sidebar mark CSS rejects the ice-plate banner treatment", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const mark = readFileSync(join(process.cwd(), "app/components/BrandMark.tsx"), "utf8");
  assert.match(css, /brand-mark-sidebar/);
  assert.match(css, /no ice plate/);
  assert.match(mark, /data-brand-slot/);
  assert.match(mark, /sidebar/);
  assert.doesNotMatch(mark, /PRODUCT_MARK_PLATE/);
  assert.ok(contrastRatio("#e8f4ff", "#070c12") >= 7, "old plate was a light rect on dark chrome");
});

test("homepage suite chrome is Ask Mike AI Suite — not Ask Mike BI as the suite title", function () {
  const home = readFileSync(join(process.cwd(), "app/components/HomeLaunchpad.tsx"), "utf8");
  const full = readFileSync(join(process.cwd(), "public/brand/full.svg"), "utf8");
  const preview = readFileSync(join(process.cwd(), "public/brand/preview.html"), "utf8");
  assert.match(home, /SUITE_NAME/);
  assert.doesNotMatch(home, /PRODUCT_NAME/);
  assert.match(home, /variant="sidebar"/);
  assert.match(full, /Ask Mike AI Suite/);
  assert.match(preview, /Ask Mike AI Suite/);
});

test("img-served brand SVGs bake light ink instead of currentColor", function () {
  const slots = ["public/brand/sidebar.svg", "public/brand/mono.svg", "public/brand/full.svg"];
  for (let i = 0; i < slots.length; i++) {
    const svg = readFileSync(join(process.cwd(), slots[i]), "utf8");
    assert.doesNotMatch(svg, /currentColor/, slots[i]);
    assert.match(svg, /#e8f4ff|#1E90FF|#5ea8ba/i, slots[i]);
  }
});

test("light full mark keeps the icon and tokenizes the suite title for AA", function () {
  const light = readFileSync(join(process.cwd(), "public/brand/full-light.svg"), "utf8");
  const dark = readFileSync(join(process.cwd(), "public/brand/full.svg"), "utf8");
  const mark = readFileSync(join(process.cwd(), "app/components/BrandMark.tsx"), "utf8");
  assert.doesNotMatch(light, /currentColor/);
  assert.match(light, /Ask Mike AI Suite/);
  assert.match(light, /#102033/);
  assert.doesNotMatch(light, /#e8f4ff/);
  assert.match(dark, /#e8f4ff/);
  assert.match(mark, /brand-mark-full-on-dark/);
  assert.match(mark, /brand-mark-full-on-light/);
  assert.match(mark, /BRAND_SLOTS\.fullLight/);
  assert.ok(contrastRatio("#102033", "#ffffff") >= 4.5);
  assert.ok(contrastRatio("#102033", "#f3f6fa") >= 4.5);
});

test("BrandMark sizes the img itself and keeps the glossy raster off chrome", function () {
  assert.equal(BRAND_FULL_USES_RASTER, false);
  const mark = readFileSync(join(process.cwd(), "app/components/BrandMark.tsx"), "utf8");
  const home = readFileSync(join(process.cwd(), "app/components/HomeLaunchpad.tsx"), "utf8");
  const auth = readFileSync(join(process.cwd(), "app/components/AuthScreen.tsx"), "utf8");
  const crm = readFileSync(join(process.cwd(), "app/components/crm/CrmHomepage.tsx"), "utf8");
  const collections = readFileSync(join(process.cwd(), "app/components/collections/CollectionsHomepage.tsx"), "utf8");
  const themes = readFileSync(join(process.cwd(), "app/settings/themes/page.tsx"), "utf8");
  assert.match(mark, /<img/);
  assert.match(mark, /dim\.className/);
  assert.match(mark, /width=\{dim\.width\}/);
  assert.match(mark, /height=\{dim\.height\}/);
  assert.match(mark, /h-16 w-16 sm:h-20 sm:w-20/);
  assert.match(home, /size="xl"/);
  assert.doesNotMatch(home, /className="h-16 w-16/);
  assert.match(auth, /size="xl"/);
  assert.doesNotMatch(crm, /ask-mike-bi-logo\.png/);
  assert.doesNotMatch(collections, /ask-mike-bi-logo\.png/);
  assert.doesNotMatch(themes, /ask-mike-bi-logo\.png/);
  assert.doesNotMatch(home, /ask-mike-bi-logo\.png/);
  assert.doesNotMatch(auth, /ask-mike-bi-logo\.png/);
});

test("login gate uses AskMike.AI and the default blue/cyan palette", function () {
  assert.equal(AUTH_SUITE_NAME, "AskMike.AI");
  assert.equal(AUTH_COMPANY_LINE, "an MCubed company");
  assert.equal(LOGIN_GATE_TOKENS.accent.toLowerCase(), "#1e90ff");
  assert.equal(LOGIN_GATE_TOKENS.dark.toLowerCase(), "#0a1018");
  assert.equal(LOGIN_GATE_TOKENS.accent2.toLowerCase(), "#00d4c8");
  assert.deepEqual(LOGIN_GATE_TOKENS, getColorScheme(DEFAULT_THEME_ID).tokens);
  assert.equal(isLoginGatePath("/login"), true);
  assert.equal(isLoginGatePath("/login/select-tenant"), true);
  assert.equal(isLoginGatePath("/login/continue"), true);
  assert.equal(isLoginGatePath("/privacy"), true);
  assert.equal(isLoginGatePath("/privacy-policy"), true);
  assert.equal(isLoginGatePath("/terms"), true);
  assert.equal(isLoginGatePath("/terms-of-service"), true);
  assert.equal(isLoginGatePath("/legal"), true);
  assert.equal(isLoginGatePath("/legal/msa"), true);
  assert.equal(isLoginGatePath("/legal/subprocessors"), true);
  assert.equal(isLoginGatePath("/legal/ai-data"), true);
  assert.equal(isLoginGatePath("/legal/security"), true);
  assert.equal(isLoginGatePath("/"), false);
  assert.equal(isLoginGatePath("/executive-overview"), false);
});
