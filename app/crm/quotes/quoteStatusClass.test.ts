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
  assert.match(open, /text-emerald-700/);
  assert.match(open, /dark:text-emerald-200/);
  assert.equal(statusClass(""), "bg-white/5 text-m-text-muted");
});

test("light quote status ink meets WCAG AA on the pill fill", function () {
  const white = "#ffffff";
  const skyFill = mixHex("#0ea5e9", white, 0.15);
  const amberFill = mixHex("#f59e0b", white, 0.15);
  const emeraldFill = mixHex("#10b981", white, 0.15);
  assert.ok(contrastRatio("#0369a1", skyFill) >= 4.5, "converted sky-700");
  assert.ok(contrastRatio("#92400e", amberFill) >= 4.5, "expired amber-800");
  assert.ok(contrastRatio("#047857", emeraldFill) >= 4.5, "open emerald-700");
});

test("QuotesTable keeps Status and $ at 390 and hides Booked SO / Days below sm", function () {
  const src = readFileSync(join(here, "QuotesTable.tsx"), "utf8");
  assert.match(src, /statusClass/);
  assert.match(src, /sm:hidden/);
  assert.match(src, />Status</);
  assert.match(src, />\$</);
  assert.match(src, /hidden[^"]*sm:table-cell">Booked SO</);
  assert.match(src, /hidden[^"]*sm:table-cell">Days</);
  assert.doesNotMatch(src, /hidden[^"]*">\$</);
  assert.match(src, /min-w-\[52rem\]/);
  assert.match(src, /min-w-\[58rem\]/);
  const tw = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");
  assert.match(tw, /darkMode:\s*\[\s*"selector",\s*'\[data-theme="dark"\]'\s*\]/);
});
