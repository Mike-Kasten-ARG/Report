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
import {
  CHROME_CONTRAST,
  DEFAULT_THEME_ID,
  LOGIN_GATE_TOKENS,
  contrastRatio,
  getColorScheme,
} from "./theme/schemes";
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
  assert.equal(tokens.dark.toLowerCase(), "#060c14");
  assert.equal(tokens.sidebar.toLowerCase(), "#03070c");
  assert.equal(tokens.card.toLowerCase(), "#162536");
  assert.equal(tokens.border.toLowerCase(), "#2f5a7a");
  assert.equal(tokens.muted.toLowerCase(), "#c9dced");
  assert.equal(getColorScheme("classic-magenta").tokens.accent.toLowerCase(), "#c2185b");
});

test("default theme chrome contrast meets WCAG AA for signed-in labels", function () {
  const tokens = getColorScheme(DEFAULT_THEME_ID).tokens;
  assert.ok(contrastRatio(tokens.text, tokens.dark) >= 12, "white on page fill");
  assert.ok(contrastRatio(tokens.text, tokens.sidebar) >= 12, "white on sidebar");
  assert.ok(contrastRatio(tokens.muted, tokens.dark) >= 10, "brighter muted on page");
  assert.ok(contrastRatio(tokens.muted, tokens.card) >= 7, "muted on lifted cards");
  assert.ok(contrastRatio(tokens.accent, tokens.dark) >= 4.5, "dodger blue still AA on dark");
  assert.ok(contrastRatio(CHROME_CONTRAST.brandLabel, tokens.sidebar) >= 12, "ice product label on rail");
  assert.ok(contrastRatio("#0a2d8c", CHROME_CONTRAST.wordmarkPlate) >= 7, "navy wordmark on ice plate");
  assert.ok(contrastRatio(tokens.onAccent, tokens.accent) >= 3, "button label on accent");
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
