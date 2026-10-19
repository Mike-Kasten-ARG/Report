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

test("combined opposite-signed GL 01 equals abs of the signed sum and a single combined query", function () {
  const cpg = slice("cpg", 18633, 12895874.13, 10061, {
    adjustments: [{ label: "01", value: -5884.61 }],
  });
  const bf = slice("bf", 8565, 3390393.36, 5483, {
    adjustments: [{ label: "01", value: 99.69 }],
  });
  const combinedQuery = slice("all", 27198, 16286267.49, 15544, {
    adjustments: [{ label: "01", value: -5884.61 + 99.69 }],
  });
  const merged = mergeArPaidSlices([cpg, bf]);
  const combined = presentArPaid(merged, true);
  const fromOneQuery = presentArPaid(combinedQuery, false);
  assert.equal(merged.adjustments[0].label, "01");
  assert.equal(merged.adjustments[0].value, -5784.92);
  assert.equal(combined.adjustments[0].label, "01");
  assert.equal(combined.adjustments[0].value, 5784.92);
  assert.equal(fromOneQuery.adjustments[0].value, 5784.92);
  assert.deepEqual(combined.adjustments, fromOneQuery.adjustments);
  assert.notEqual(combined.adjustments[0].value, 5884.61 + 99.69);
  const decimals = String(combined.adjustments[0].value).split(".")[1] || "";
  assert.ok(decimals.length <= 2, combined.adjustments[0].value);

  const noisy = presentArPaid(
    mergeArPaidSlices([
      slice("cpg", 1, 1, 1, { adjustments: [{ label: "01", value: -100.11 }] }),
      slice("bf", 1, 1, 1, { adjustments: [{ label: "01", value: 4461.52 }] }),
    ]),
    true
  );
  assert.equal(noisy.adjustments[0].value, 4361.41);
  const noisyDecimals = String(noisy.adjustments[0].value).split(".")[1] || "";
  assert.ok(noisyDecimals.length <= 2, noisy.adjustments[0].value);
});

test("combined KPIs and adjustments equal the sum of single-tenant slices", function () {
  const cpg = slice("cpg", 18633, 12895874.13, 10061, {
    kpis: {
      invoices: 18633,
      paid: 12895874.13,
      onTime: 10061,
      discount: 3360.96,
      dpoSum: 733785,
      dpoN: 18633,
    },
    discounts: [{ period: "2026", value: 3360.96 }],
    adjustments: [
      { label: "01", value: -5884.61 },
      { label: "02", value: 100.5 },
    ],
  });
  const bf = slice("bf", 8565, 3390393.36, 5483, {
    kpis: {
      invoices: 8565,
      paid: 3390393.36,
      onTime: 5483,
      discount: 1769.65,
      dpoSum: 268616,
      dpoN: 8565,
    },
    discounts: [{ period: "2026", value: 1769.65 }],
    adjustments: [
      { label: "01", value: 99.69 },
      { label: "02", value: 40.25 },
    ],
  });
  const merged = mergeArPaidSlices([cpg, bf]);
  const combined = presentArPaid(merged, true);
  const cpgJson = presentArPaid(cpg, false);
  const bfJson = presentArPaid(bf, false);

  assert.equal(combined.kpis.invoices, cpgJson.kpis.invoices + bfJson.kpis.invoices);
  assert.equal(combined.kpis.paid, cpgJson.kpis.paid + bfJson.kpis.paid);
  assert.equal(combined.kpis.discount, cpgJson.kpis.discount + bfJson.kpis.discount);
  assert.equal(combined.discounts[0].value, cpgJson.discounts[0].value + bfJson.discounts[0].value);
  assert.equal(merged.kpis.invoices, cpg.kpis.invoices + bf.kpis.invoices);
  assert.equal(merged.kpis.paid, cpg.kpis.paid + bf.kpis.paid);
  assert.equal(merged.kpis.onTime, cpg.kpis.onTime + bf.kpis.onTime);
  assert.equal(merged.kpis.discount, cpg.kpis.discount + bf.kpis.discount);
  assert.equal(merged.kpis.dpoSum, cpg.kpis.dpoSum + bf.kpis.dpoSum);
  assert.equal(merged.kpis.dpoN, cpg.kpis.dpoN + bf.kpis.dpoN);

  const signedByLabel: Record<string, number> = {};
  const singles = [cpg, bf];
  for (let i = 0; i < singles.length; i++) {
    const rows = singles[i].adjustments;
    for (let a = 0; a < rows.length; a++) {
      signedByLabel[rows[a].label] = (signedByLabel[rows[a].label] || 0) + rows[a].value;
    }
  }
  const mergedByLabel: Record<string, number> = {};
  for (let a = 0; a < merged.adjustments.length; a++) {
    mergedByLabel[merged.adjustments[a].label] = merged.adjustments[a].value;
  }
  assert.deepEqual(mergedByLabel, signedByLabel);

  const presentedByLabel: Record<string, number> = {};
  for (let a = 0; a < combined.adjustments.length; a++) {
    presentedByLabel[combined.adjustments[a].label] = combined.adjustments[a].value;
  }
  const expectedPresented: Record<string, number> = {};
  const labels = Object.keys(signedByLabel);
  for (let i = 0; i < labels.length; i++) {
    expectedPresented[labels[i]] = Math.abs(Math.round(signedByLabel[labels[i]] * 100) / 100);
  }
  assert.deepEqual(presentedByLabel, expectedPresented);
  assert.equal(presentedByLabel["01"], 5784.92);
  assert.equal(presentedByLabel["02"], 140.75);
});

test("single-tenant present is unchanged for signed or already-abs adjustments", function () {
  const signed = slice("cpg", 10, 100, 10, {
    adjustments: [
      { label: "01", value: -5884.61 },
      { label: "02", value: 40.25 },
    ],
  });
  const alreadyAbs = slice("cpg", 10, 100, 10, {
    adjustments: [
      { label: "01", value: 5884.61 },
      { label: "02", value: 40.25 },
    ],
  });
  const json = presentArPaid(signed, false);
  const todayJson = presentArPaid(alreadyAbs, false);
  assert.deepEqual(json, todayJson);
  assert.equal(json.adjustments[0].value, 5884.61);
  assert.equal(json.adjustments[1].value, 40.25);
  assert.equal(json.topOnTime[0].tenant, undefined);
  assert.doesNotMatch(JSON.stringify(json), /tenant/);
  assert.equal(json.kpis.invoices, 10);
  assert.equal(json.kpis.paid, 100);
  assert.equal(json.kpis.onTimePct, 100);
  assert.equal(json.kpis.discount, 10);
  assert.equal(json.kpis.dpo, 4);
});
