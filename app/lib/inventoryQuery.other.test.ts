import assert from "node:assert/strict";
import { test } from "node:test";
import { groupTopN, namedDonutLabels, aggregateLabeledValues } from "./inventoryQuery";

test("Other uses the same named-vendor set as the donut", function () {
  const rows = [
    { label: "MERSEN", value: 900 },
    { label: "MERSEN", value: 50 },
  ];
  for (let i = 0; i < 10; i++) rows.push({ label: "V" + i, value: (10 - i) * 100 });
  const named = namedDonutLabels(rows);
  assert.ok(named.indexOf("MERSEN") >= 0);
  assert.equal(named.indexOf("Other"), -1);
  assert.equal(named.length, 8);
  const slices = groupTopN(aggregateLabeledValues(rows), 8);
  const other = slices.filter(function (row) { return row.label === "Other"; })[0];
  let remainder = 0;
  const aggregated = aggregateLabeledValues(rows);
  for (let i = 0; i < aggregated.length; i++) {
    if (named.indexOf(aggregated[i].label) < 0) remainder += aggregated[i].value;
  }
  assert.equal(remainder, other.value);
  assert.ok(remainder < 950);
});
