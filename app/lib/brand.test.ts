import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS_PRODUCT_NAME,
  CRM_PRODUCT_NAME,
  PRODUCT_ICON_SRC,
  PRODUCT_LOGO_SRC,
  PRODUCT_NAME,
} from "./brand";
import { PRODUCTS } from "./products";
import { DEFAULT_THEME_ID, LOGIN_GATE_TOKENS, getColorScheme } from "./theme/schemes";
import { isLoginGatePath } from "./theme/apply";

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

test("login gate keeps the pre-rebrand plum/magenta palette", function () {
  assert.equal(LOGIN_GATE_TOKENS.accent.toLowerCase(), "#c2185b");
  assert.equal(LOGIN_GATE_TOKENS.dark.toLowerCase(), "#1a1024");
  assert.equal(LOGIN_GATE_TOKENS.accent2.toLowerCase(), "#6d2b78");
  assert.equal(isLoginGatePath("/login"), true);
  assert.equal(isLoginGatePath("/login/select-tenant"), true);
  assert.equal(isLoginGatePath("/login/continue"), true);
  assert.equal(isLoginGatePath("/"), false);
  assert.equal(isLoginGatePath("/executive-overview"), false);
});
