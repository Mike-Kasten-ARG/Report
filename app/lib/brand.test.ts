import test from "node:test";
import assert from "node:assert/strict";
import {
  AUTH_COMPANY_LINE,
  AUTH_SUITE_NAME,
  COLLECTIONS_PRODUCT_NAME,
  CRM_PRODUCT_NAME,
  PRODUCT_ICON_SRC,
  PRODUCT_LOGO_SRC,
  PRODUCT_MARK_PLATE,
  PRODUCT_NAME,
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

test("wordmark ice plate keeps navy logo letters readable on dark chrome", function () {
  assert.equal(PRODUCT_MARK_PLATE.toLowerCase(), "#e8f4ff");
  assert.ok(contrastRatio("#0a2d8c", PRODUCT_MARK_PLATE) >= 7, "navy type on ice plate");
  assert.ok(contrastRatio("#0a2d8c", "#070c12") < 2, "navy type on header is the unreadable baseline");
});

test("login gate uses Ask Mike AI Tools and the default blue/cyan palette", function () {
  assert.equal(AUTH_SUITE_NAME, "Ask Mike AI Tools");
  assert.equal(AUTH_COMPANY_LINE, "an MCubed company");
  assert.equal(LOGIN_GATE_TOKENS.accent.toLowerCase(), "#1e90ff");
  assert.equal(LOGIN_GATE_TOKENS.dark.toLowerCase(), "#0a1018");
  assert.equal(LOGIN_GATE_TOKENS.accent2.toLowerCase(), "#00d4c8");
  assert.deepEqual(LOGIN_GATE_TOKENS, getColorScheme(DEFAULT_THEME_ID).tokens);
  assert.equal(isLoginGatePath("/login"), true);
  assert.equal(isLoginGatePath("/login/select-tenant"), true);
  assert.equal(isLoginGatePath("/login/continue"), true);
  assert.equal(isLoginGatePath("/"), false);
  assert.equal(isLoginGatePath("/executive-overview"), false);
});
