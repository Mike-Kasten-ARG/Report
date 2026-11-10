import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { formatLevelPct, formatSignedPct } from "./formatSigned";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

const LEVEL_KPI_PAGES = [
  "app/operations-dash/overview/page.tsx",
  "app/operations-dash/warehouse/page.tsx",
  "app/gl-dash/overview/page.tsx",
  "app/invoice-dash/overview/page.tsx",
  "app/invoice-dash/detail/page.tsx",
  "app/invoice-dash/margin/page.tsx",
  "app/mikes-360/vendor/page.tsx",
  "app/ar-ap-dash/open/page.tsx",
  "app/ar-ap-dash/ap-open/page.tsx",
  "app/ar-ap-dash/paid/page.tsx",
  "app/open-order-dash/quotes/page.tsx",
  "app/open-order-dash/customer-breakdown/page.tsx",
  "app/inventory-dash/gmroi/page.tsx",
];

test("fill rate and other level KPI cards use formatLevelPct, never formatSignedPct", function () {
  assert.equal(formatLevelPct(0.562, false), "56.2%");
  assert.notEqual(formatLevelPct(0.562, false)[0], "+");
  assert.equal(formatSignedPct(0.562, false), "+56.2%");

  for (let i = 0; i < LEVEL_KPI_PAGES.length; i++) {
    const src = read(LEVEL_KPI_PAGES[i]);
    assert.equal(src.indexOf("formatLevelPct") >= 0, true, LEVEL_KPI_PAGES[i] + " should call formatLevelPct");
    assert.equal(src.indexOf("formatSignedPct"), -1, LEVEL_KPI_PAGES[i] + " must not call formatSignedPct");
  }

  const ops = read("app/operations-dash/overview/page.tsx");
  assert.equal(ops.indexOf("formatLevelPct(kpis.fillRate)") >= 0, true);
  assert.equal(ops.indexOf("formatLevelPct(kpis.backorderRate)") >= 0, true);
  assert.equal(ops.indexOf("fmtPct("), -1);

  const twoDigit = [
    read("app/ar-ap-dash/open/page.tsx"),
    read("app/ar-ap-dash/ap-open/page.tsx"),
    read("app/ar-ap-dash/paid/page.tsx"),
    read("app/open-order-dash/quotes/page.tsx"),
  ];
  for (let i = 0; i < twoDigit.length; i++) {
    assert.equal(twoDigit[i].indexOf("digits: 2") >= 0, true, "2-decimal KPI cards must pass digits: 2");
    assert.equal(twoDigit[i].indexOf('empty: "0.00') >= 0, true, "2-decimal KPI cards keep 0.00 empty/zero");
  }
  assert.equal(formatLevelPct(null, { alreadyPercent: true, digits: 2, empty: "0.00%" }), "0.00%");
  assert.equal(formatLevelPct(12.34, { alreadyPercent: true, digits: 2, empty: "0.00", suffix: "" }), "12.34");
});
