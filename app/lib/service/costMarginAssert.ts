import assert from "node:assert/strict";

const COST_KEYS = [
  "cost",
  "unitCost",
  "laborCost",
  "margin",
  "marginPct",
  "targetMargin",
  "snapCost",
  "profit",
  "grossProfit",
  "costTotal",
];

export function assertNoCostKeys(value: unknown, path = "$"): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) assertNoCostKeys(value[i], path + "[" + i + "]");
    return;
  }
  if (!value || typeof value !== "object") return;
  const row = value as Record<string, unknown>;
  for (let i = 0; i < COST_KEYS.length; i++) {
    const key = COST_KEYS[i];
    assert.equal(Object.prototype.hasOwnProperty.call(row, key), false, path + "." + key + " must be absent");
  }
  const keys = Object.keys(row);
  for (let i = 0; i < keys.length; i++) assertNoCostKeys(row[keys[i]], path + "." + keys[i]);
}

export function assertHasCostKeys(value: unknown, keys: string[]): void {
  const json = JSON.stringify(value);
  for (let i = 0; i < keys.length; i++) {
    assert.equal(json.indexOf('"' + keys[i] + '"') >= 0, true, "expected key " + keys[i]);
  }
}
