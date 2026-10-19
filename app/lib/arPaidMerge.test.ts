import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeArPaidSlices, presentArPaid, type ArPaidSlice } from "./arPaidMerge";

function slice(tag: string, invoices: number, paid: number, onTime: number, extra?: Partial<ArPaidSlice>): ArPaidSlice {
  return {
    tag: tag,
    kpis: {
      invoices: invoices,
      paid: paid,
      onTime: onTime,
      discount: tag === "cpg" ? 10 : 5,
      dpoSum: 4 * invoices,
      dpoN: invoices,
    },
    timeline: [
      { month: "2026-09", disc_flag: "Non-Discounted Customer", invoices: invoices, on_time: onTime },
    ],
    discounts: [{ period: "2026", value: tag === "cpg" ? 10 : 5 }],
    adjustments: [{ label: "Misc", value: tag === "cpg" ? 2 : 3 }],
    ranked: [
      { cust: "1001", name: "Shared Co", invoices: invoices, pct: tag === "cpg" ? 90 : 70 },
    ],
    customers: ["Shared Co"],
    selectedCustomer: "",
    ...extra,
  };
}

test("combined AR paid merge equals the sum of per-tenant slices", function () {
  const merged = mergeArPaidSlices([slice("cpg", 10, 100, 8), slice("bf", 5, 50, 4)]);
  assert.equal(merged.kpis.invoices, 15);
  assert.equal(merged.kpis.paid, 150);
  assert.equal(merged.kpis.onTime, 12);
  assert.equal(merged.kpis.discount, 15);
  assert.equal(merged.kpis.dpoSum, 60);
  assert.equal(merged.kpis.dpoN, 15);
  const json = presentArPaid(merged, true);
  assert.equal(json.kpis.invoices, 15);
  assert.equal(json.kpis.paid, 150);
  assert.equal(json.kpis.onTimePct, 80);
  assert.equal(json.kpis.discount, 15);
  assert.equal(json.kpis.dpo, 4);
  assert.equal(json.discounts[0].value, 15);
  assert.equal(json.adjustments[0].value, 5);
  assert.equal(json.topOnTime.length, 2);
  const tags = json.topOnTime.map(function (row) {
    return row.tenant;
  }).sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  assert.equal(json.topOnTime[0].cust, "1001");
  assert.equal(json.timeline[0].nonDiscounted, 80);
});

test("single-mode present omits tenant on ranked rows", function () {
  const json = presentArPaid(slice("cpg", 10, 100, 10), false);
  assert.equal(json.topOnTime[0].tenant, undefined);
  assert.doesNotMatch(JSON.stringify(json.topOnTime[0]), /tenant/);
});
