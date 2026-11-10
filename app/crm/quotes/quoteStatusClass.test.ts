import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio } from "../../lib/theme/appearance";
import { statusClass } from "./quoteStatusClass";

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

test("statusClass returns light-readable ink for converted, expired, and open", function () {
  const converted = statusClass("converted");
  const expired = statusClass("Expired");
  const open = statusClass("OPEN");
  assert.match(converted, /text-sky-700/);
  assert.match(converted, /dark:text-sky-200/);
  assert.match(expired, /text-amber-800/);
  assert.match(expired, /dark:text-amber-200/);
  assert.match(open, /text-emerald-800/);
  assert.match(open, /dark:text-emerald-200/);
  assert.equal(statusClass(""), "bg-white/5 text-m-text-muted");
});

test("light quote status ink meets WCAG AA on white and even-row stripe fills", function () {
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
  const lightBlock = css.slice(css.indexOf('html[data-theme="light"]'));
  assert.match(lightBlock, /--table-stripe:\s*236 241 247/);
  const white = "#ffffff";
  const stripe = "#ecf1f7";
  const rows = { white: white, stripe: stripe };
  const badges = [
    { name: "converted", ink: "#0369a1", fill: "#0ea5e9" },
    { name: "expired", ink: "#92400e", fill: "#f59e0b" },
    { name: "open", ink: "#065f46", fill: "#10b981" },
  ];
  const names = Object.keys(rows);
  for (let i = 0; i < names.length; i++) {
    const rowName = names[i];
    const row = rows[rowName as keyof typeof rows];
    for (let j = 0; j < badges.length; j++) {
      const badge = badges[j];
      const fill = mixHex(badge.fill, row, 0.15);
      const ratio = contrastRatio(badge.ink, fill);
      assert.ok(
        ratio >= 4.5,
        badge.name + " on " + rowName + " " + fill + " is " + ratio.toFixed(3) + ":1"
      );
    }
  }
});

test("QuotesTable keeps Status and $ at 390, shows Booked SO on cards, and hides Days below sm", function () {
  const src = readFileSync(join(here, "QuotesTable.tsx"), "utf8");
  assert.match(src, /statusClass/);
  assert.match(src, /sm:hidden/);
  assert.match(src, />Status</);
  assert.match(src, />\$</);
  assert.match(src, /hidden[^"]*sm:table-cell">Booked SO</);
  assert.match(src, /hidden[^"]*sm:table-cell">Days</);
  assert.doesNotMatch(src, /hidden[^"]*">\$</);
  const cardBlock = src.slice(src.indexOf("sm:hidden"), src.indexOf("hidden overflow-x-auto"));
  assert.match(cardBlock, /<BookedSoLink quote=\{quote\} \/>/);
  assert.doesNotMatch(cardBlock, /formatDaysToConvert/);
  assert.match(src, /min-w-\[52rem\]/);
  assert.match(src, /min-w-\[58rem\]/);
  const tw = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");
  assert.match(tw, /darkMode:\s*\[\s*"selector",\s*'\[data-theme="dark"\]'\s*\]/);
});
