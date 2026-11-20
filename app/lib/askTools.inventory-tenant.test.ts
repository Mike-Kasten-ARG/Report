import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

function pick(obj: Record<string, unknown> | null | undefined, keys: string[]) {
  const out: Record<string, unknown> = {};
  if (!obj) return out;
  for (let i = 0; i < keys.length; i++) out[keys[i]] = obj[keys[i]];
  return out;
}

test("Ask inventory pick() keeps tenant on shorts and GMROI SKU rows", function () {
  const tools = readFileSync(path.join(process.cwd(), "app/lib/askTools.ts"), "utf8");
  assert.match(
    tools,
    /name: "get_inventory_shorts"[\s\S]{0,2500}pick\(row, \["tenant", "prod", "vendor", "rank", "oh", "onPo", "shortQty", "shortValue", "weeksCover"\]\)/
  );
  assert.match(
    tools,
    /name: "get_inventory_gmroi"[\s\S]{0,3000}pick\(row, \["tenant", "prod", "vendor", "rank", "gmroi", "turns", "gmPct", "value", "gp12w"\]\)/
  );
  assert.match(
    tools,
    /name: "get_inventory_gmroi"[\s\S]{0,3500}pick\(row, \["tenant", "prod", "vendor", "rank", "gmroi", "turns", "value", "gp12w"\]\)/
  );
  assert.match(tools, /topValue: firstN\(data\.topValue, 8\)/);
  assert.doesNotMatch(
    tools,
    /name: "get_inventory_shorts"[\s\S]{0,2500}pick\(row, \["prod", "vendor", "rank", "oh"/
  );

  const row = {
    tenant: "bf",
    prod: "SKU-SHARE",
    vendor: "Acme",
    rank: "A",
    oh: 0,
    onPo: 1,
    shortQty: 4,
    shortValue: 80,
    weeksCover: 0,
    extra: "drop me",
  };
  assert.deepEqual(pick(row, ["tenant", "prod", "vendor", "rank", "oh", "onPo", "shortQty", "shortValue", "weeksCover"]), {
    tenant: "bf",
    prod: "SKU-SHARE",
    vendor: "Acme",
    rank: "A",
    oh: 0,
    onPo: 1,
    shortQty: 4,
    shortValue: 80,
    weeksCover: 0,
  });
});
