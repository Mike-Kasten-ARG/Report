import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { COLOR_SCHEMES } from "../theme/schemes";
import { appearanceTokens, contrastRatio } from "../theme/appearance";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");

function src(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

test("N5: invoice and estimate tax labels use formatTaxRate, not integer percent", function () {
  const invoice = src("app/components/service/invoices/InvoiceDoc.tsx");
  const totals = src("app/components/service/estimates/TotalsPanel.tsx");
  assert.match(invoice, /formatTaxRate\(invoice\.taxRate\)/);
  assert.match(totals, /formatTaxRate\(settings\.taxRate\)/);
  assert.doesNotMatch(invoice, /Math\.round\(invoice\.taxRate \* 100\)/);
  assert.doesNotMatch(totals, /Math\.round\(settings\.taxRate \* 100\)/);
});

test("MF9: D estimate/invoice links use text-m-text underline, not text-m-accent", function () {
  const files = [
    "app/service/estimates/page.tsx",
    "app/service/invoices/page.tsx",
    "app/service/invoices/[id]/page.tsx",
    "app/components/service/invoices/InvoiceDoc.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const text = src(files[i]);
    assert.match(text, /text-m-text underline/, files[i]);
    assert.doesNotMatch(text, /text-m-accent/, files[i]);
  }
});

test("MF9: D error copy is theme-aware rose-800 / dark rose-300", function () {
  const files = [
    "app/components/service/invoices/RecordPayment.tsx",
    "app/components/service/invoices/EmailInvoice.tsx",
    "app/components/service/invoices/JobInvoiceTab.tsx",
    "app/components/service/estimates/JobEstimatesTab.tsx",
    "app/service/estimates/[id]/present/page.tsx",
    "app/service/estimates/[id]/print/page.tsx",
  ];
  for (let i = 0; i < files.length; i++) {
    const text = src(files[i]);
    assert.match(text, /text-rose-800 dark:text-rose-300/, files[i]);
    assert.doesNotMatch(text, /[^:]text-rose-300/, files[i]);
  }
});

test("M6: AssemblyLine and OptionCards use 800/900 light tones", function () {
  const assembly = src("app/components/service/estimates/AssemblyLine.tsx");
  const cards = src("app/components/service/estimates/OptionCards.tsx");
  assert.match(assembly, /text-amber-900 dark:text-amber-200/);
  assert.match(assembly, /text-amber-900 dark:text-amber-100/);
  assert.match(assembly, /text-emerald-900 dark:text-emerald-100/);
  assert.doesNotMatch(assembly, /[^:]text-amber-200/);
  assert.doesNotMatch(assembly, /[^:]text-amber-100/);
  assert.doesNotMatch(assembly, /[^:]text-emerald-100/);
  assert.match(cards, /text-emerald-800 dark:text-emerald-300/);
  assert.doesNotMatch(cards, /[^:]text-emerald-300/);
});

test("M6: light 800/900 tones meet 4.5:1 on white card", function () {
  const lightCard = "#ffffff";
  const tones = [
    ["amber-900", "#78350f"],
    ["amber-800", "#92400e"],
    ["emerald-900", "#064e3b"],
    ["emerald-800", "#065f46"],
  ];
  for (let i = 0; i < tones.length; i++) {
    const r = contrastRatio(tones[i][1], lightCard);
    assert.ok(r >= 4.5, tones[i][0] + " " + r.toFixed(2));
  }
});

test("MF9: text-m-text meets 4.5:1 on page and card across schemes", function () {
  let min = 99;
  const fails: string[] = [];
  for (let i = 0; i < COLOR_SCHEMES.length; i++) {
    const s = COLOR_SCHEMES[i];
    for (const mode of ["light", "dark"] as const) {
      const t = appearanceTokens(mode, s.tokens);
      const page = contrastRatio(t.text, t.dark);
      const card = contrastRatio(t.text, t.card);
      const r = Math.min(page, card);
      if (r < min) min = r;
      if (r < 4.5) fails.push(s.id + "/" + mode + "=" + r.toFixed(2));
    }
  }
  assert.equal(fails.join(", "), "");
  assert.ok(min >= 4.5, "min text contrast " + min.toFixed(2));
});
