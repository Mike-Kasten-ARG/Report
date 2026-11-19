import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio, DARK_THEME_TOKENS, LIGHT_THEME_TOKENS } from "../../lib/theme/appearance";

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

const SKY_100 = "#e0f2fe";
const SKY_700 = "#0369a1";
const SKY_500 = "#0ea5e9";
const FILL_ALPHA = 0.15;
const SALESPERSON_TONE = "border-sky-400/45 bg-sky-500/15 text-sky-700 dark:text-sky-100";

test("salesperson badge uses Light sky-700 ink and keeps Dark sky-100", function () {
  const src = readFileSync(join(here, "CrmBookModeBadge.tsx"), "utf8");
  assert.match(src, /CRM_SALESPERSON_BADGE_TONE = "/);
  assert.equal(src.indexOf(SALESPERSON_TONE) >= 0, true);
  assert.match(src, /text-sky-700 dark:text-sky-100/);
  assert.doesNotMatch(src, /return "border-sky-400\/45 bg-sky-500\/15 text-sky-100"/);
  const tw = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");
  assert.match(tw, /darkMode:\s*\[\s*"selector",\s*'\[data-theme="dark"\]'\s*\]/);
});

test("salesperson badge Light text meets 4.5:1; Dark sky-100 is unchanged and still AA", function () {
  const lightFillOnWhite = mixHex(SKY_500, "#ffffff", FILL_ALPHA);
  const lightFillOnPage = mixHex(SKY_500, LIGHT_THEME_TOKENS.dark, FILL_ALPHA);
  const lightFillOnSidebar = mixHex(SKY_500, LIGHT_THEME_TOKENS.sidebar, FILL_ALPHA);
  const oldOnWhite = contrastRatio(SKY_100, lightFillOnWhite);
  const oldOnPage = contrastRatio(SKY_100, lightFillOnPage);
  const newOnWhite = contrastRatio(SKY_700, lightFillOnWhite);
  const newOnPage = contrastRatio(SKY_700, lightFillOnPage);
  const newOnSidebar = contrastRatio(SKY_700, lightFillOnSidebar);
  assert.ok(oldOnWhite < 4.5, "old sky-100 on light fill was " + oldOnWhite.toFixed(3) + ":1");
  assert.ok(oldOnPage < 4.5, "old sky-100 on light page fill was " + oldOnPage.toFixed(3) + ":1");
  assert.ok(newOnWhite >= 4.5, "sky-700 on white fill is " + newOnWhite.toFixed(3) + ":1");
  assert.ok(newOnPage >= 4.5, "sky-700 on page fill is " + newOnPage.toFixed(3) + ":1");
  assert.ok(newOnSidebar >= 4.5, "sky-700 on sidebar fill is " + newOnSidebar.toFixed(3) + ":1");

  const darkFillOnCard = mixHex(SKY_500, DARK_THEME_TOKENS.card, FILL_ALPHA);
  const darkFillOnSidebar = mixHex(SKY_500, DARK_THEME_TOKENS.sidebar, FILL_ALPHA);
  const darkOnCard = contrastRatio(SKY_100, darkFillOnCard);
  const darkOnSidebar = contrastRatio(SKY_100, darkFillOnSidebar);
  assert.ok(darkOnCard >= 4.5, "dark sky-100 on card fill is " + darkOnCard.toFixed(3) + ":1");
  assert.ok(darkOnSidebar >= 4.5, "dark sky-100 on sidebar fill is " + darkOnSidebar.toFixed(3) + ":1");
});
