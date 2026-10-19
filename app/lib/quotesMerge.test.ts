import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyQuoteDashboardKpis } from "./quoteDashboardStatus";
import { mergeQuoteDashSlices, presentQuoteDash, type QuoteDashSlice } from "./quotesMerge";

function slice(tag: string, quotes: number, extra?: Partial<QuoteDashSlice>): QuoteDashSlice {
  const converted = tag === "cpg" ? 2 : 1;
  const expired = tag === "cpg" ? 1 : 0;
  const open = quotes - converted - expired;
  const kpis = emptyQuoteDashboardKpis();
  kpis.quotes = quotes;
  kpis.quoted = tag === "cpg" ? 200 : 50;
  kpis.gp = tag === "cpg" ? 40 : 10;
  kpis.converted = converted;
  kpis.expired = expired;
  kpis.open = open;
  kpis.openQuotes = open;
  kpis.openQuoted = open * 10;
  kpis.openGp = open * 2;
  kpis.gpPct = kpis.quoted ? (kpis.gp / kpis.quoted) * 100 : 0;
  kpis.fulfilledPct = quotes ? (converted / quotes) * 100 : 0;
  kpis.expiredPct = quotes ? (expired / quotes) * 100 : 0;
  kpis.openPct = quotes ? (open / quotes) * 100 : 0;
  return {
    tag: tag,
    kpis: kpis,
    branches: [{ label: "DAL", value: quotes }],
    timeline: [{ month: "2026-09", quotes: quotes, converted: converted }],
    warehouses: tag === "cpg" ? ["WH-A", "WH-B"] : ["WH-B"],
    writers: [tag.toUpperCase() + " Writer"],
    customers: ["Shared Co"],
    ...extra,
  };
}

test("combined quotes merge equals the sum of per-tenant slices and keeps shared branches apart", function () {
  const merged = mergeQuoteDashSlices([slice("cpg", 4), slice("bf", 2)]);
  assert.equal(merged.kpis.quotes, 6);
  assert.equal(merged.kpis.quoted, 250);
  assert.equal(merged.kpis.gp, 50);
  assert.equal(merged.kpis.converted, 3);
  assert.equal(merged.kpis.expired, 1);
  assert.equal(merged.kpis.open, 2);
  assert.equal(merged.kpis.openQuoted, 20);
  assert.equal(merged.kpis.fulfilledPct, 50);
  const json = presentQuoteDash(merged, true);
  assert.equal(json.kpis.quotes, 6);
  assert.equal(json.kpis.quoted, 250);
  assert.equal(json.branches.length, 2);
  const tags = json.branches
    .map(function (row) {
      return row.tenant;
    })
    .sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  assert.equal(json.branches[0].label, "DAL");
  assert.equal(json.timeline[0].quotes, 6);
  assert.equal(json.timeline[0].converted, 3);
  assert.equal(json.timeline[0].pct, 50);
  assert.deepEqual(json.warehouses, ["WH-A", "WH-B"]);
});

test("single-mode present omits tenant on quote branches", function () {
  const json = presentQuoteDash(slice("cpg", 4), false);
  assert.equal(json.branches[0].tenant, undefined);
  assert.doesNotMatch(JSON.stringify(json.branches[0]), /tenant/);
  assert.equal(json.kpis.quotes, 4);
  assert.equal(json.conversion.filter(function (row) { return row.label === "Converted"; })[0].value, 2);
});
