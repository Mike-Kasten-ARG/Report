import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { contrastRatio, DARK_THEME_TOKENS, LIGHT_THEME_TOKENS } from "../../../lib/theme/appearance";

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, "../../../..");

/** Tailwind blue-800 — Light dashboard job links. */
const LIGHT_DASHBOARD_LINK = "#1e40af";
/** Dark primary fill override (white on #1E90FF is 3.24:1). */
const DARK_PRIMARY_BTN = "#1565c0";
const TABLE_STRIPE = "#ecf1f7";

test("dashboard job links meet AA 4.5:1 in Light and Dark", function () {
  const src = readFileSync(join(dir, "DashboardView.tsx"), "utf8");
  assert.match(src, /text-blue-800 hover:underline dark:text-m-accent/);
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, LIGHT_THEME_TOKENS.card) >= 4.5, "light card");
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, LIGHT_THEME_TOKENS.dark) >= 4.5, "light page");
  assert.ok(contrastRatio(LIGHT_DASHBOARD_LINK, TABLE_STRIPE) >= 4.5, "light table stripe");
  assert.ok(contrastRatio(DARK_THEME_TOKENS.accent, DARK_THEME_TOKENS.card) >= 4.5, "dark card");
  assert.ok(contrastRatio(DARK_THEME_TOKENS.accent, DARK_THEME_TOKENS.dark) >= 4.5, "dark page");
});

test("dark primary button fill meets AA 4.5:1; Light primary stays token accent", function () {
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  assert.match(css, /html:not\(\[data-theme="light"\]\) \.ui-btn-primary/);
  assert.match(css, /background-color: #1565c0;/);
  assert.ok(contrastRatio("#ffffff", "#1E90FF") < 4.5, "legacy dodger-blue fill fails AA");
  assert.ok(contrastRatio("#ffffff", DARK_PRIMARY_BTN) >= 4.5, "dark primary fill");
  assert.ok(contrastRatio(LIGHT_THEME_TOKENS.onAccent, LIGHT_THEME_TOKENS.accent) >= 4.5, "light primary");
});
