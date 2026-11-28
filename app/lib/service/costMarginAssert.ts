import assert from "node:assert/strict";

const COST_KEYS = [
  "cost",
  "unitCost",
  "laborCost",
  "margin",
  "marginPct",
  "targetMargin",
  "snapCost",
  "snapMaterials",
  "materials",
  "profit",
  "grossProfit",
  "costTotal",
];

export function assertAbsent(value: unknown, key: string, path: string): void {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  assert.ok(row, path + " must be an object");
  assert.equal(Object.prototype.hasOwnProperty.call(row, key), false, path + "." + key + " must be absent");
}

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

function asObj(value: unknown, path: string): Record<string, unknown> {
  assert.equal(!!value && typeof value === "object" && !Array.isArray(value), true, path + " must be an object");
  return value as Record<string, unknown>;
}

/** Pin the E2E leak paths: nested price.cost, materials, snaps, catalog maps, settings. */
export function assertEstimatePayloadStripped(body: unknown): void {
  assertNoCostKeys(body);
  const root = asObj(body, "$");
  if (root.estimate) {
    const estimate = asObj(root.estimate, "$.estimate");
    const options = estimate.options;
    assert.ok(Array.isArray(options), "$.estimate.options");
    for (let i = 0; i < (options as unknown[]).length; i++) {
      const option = asObj((options as unknown[])[i], "$.estimate.options[" + i + "]");
      const totals = asObj(option.totals, "$.estimate.options[" + i + "].totals");
      assertAbsent(totals, "cost", "$.estimate.options[" + i + "].totals");
      assertAbsent(totals, "profit", "$.estimate.options[" + i + "].totals");
      assertAbsent(totals, "margin", "$.estimate.options[" + i + "].totals");
      assertAbsent(totals, "materials", "$.estimate.options[" + i + "].totals");
      const lines = Array.isArray(option.lines) ? (option.lines as unknown[]) : [];
      for (let j = 0; j < lines.length; j++) {
        const line = asObj(lines[j], "$.estimate.options[" + i + "].lines[" + j + "]");
        assertAbsent(line, "snapCost", "$.estimate.options[" + i + "].lines[" + j + "]");
        assertAbsent(line, "snapMaterials", "$.estimate.options[" + i + "].lines[" + j + "]");
        if (line.price) {
          const price = asObj(line.price, "$.estimate.options[" + i + "].lines[" + j + "].price");
          assertAbsent(price, "cost", "$.estimate.options[" + i + "].lines[" + j + "].price");
          assertAbsent(price, "materials", "$.estimate.options[" + i + "].lines[" + j + "].price");
        }
      }
    }
  }
  if (root.catalog) {
    const catalog = asObj(root.catalog, "$.catalog");
    const groups = ["parts", "models", "services"] as const;
    for (let g = 0; g < groups.length; g++) {
      const map = catalog[groups[g]];
      if (!map || typeof map !== "object") continue;
      const ids = Object.keys(map as Record<string, unknown>);
      for (let i = 0; i < ids.length; i++) {
        assertAbsent((map as Record<string, unknown>)[ids[i]], "cost", "$.catalog." + groups[g] + "." + ids[i]);
      }
    }
  }
  if (root.settings) {
    assertAbsent(root.settings, "laborCost", "$.settings");
    assertAbsent(root.settings, "targetMargin", "$.settings");
  }
}
