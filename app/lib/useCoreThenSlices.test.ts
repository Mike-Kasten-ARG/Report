import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeCoreSlices, progressiveDashUrls, DASH_SLICES_START_DELAY_MS } from "./useCoreThenSlices";

test("progressiveDashUrls keeps the existing query suffix", function () {
  assert.deepEqual(progressiveDashUrls("/api/inventory/overview/core", "/api/inventory/overview", ""), {
    core: "/api/inventory/overview/core",
    slices: "/api/inventory/overview",
  });
  assert.deepEqual(
    progressiveDashUrls("/api/purchasing/overview/core", "/api/purchasing/overview", "?branch=01"),
    {
      core: "/api/purchasing/overview/core?branch=01",
      slices: "/api/purchasing/overview?branch=01",
    }
  );
  assert.deepEqual(
    progressiveDashUrls("/api/returns/overview/core", "/api/returns/overview", "?year=2026"),
    {
      core: "/api/returns/overview/core?year=2026",
      slices: "/api/returns/overview?year=2026",
    }
  );
});

test("mergeCoreSlices overlays slices onto core KPIs", function () {
  const merged = mergeCoreSlices(
    { partial: "core", kpis: { totalValue: 10 }, demandSeries: [{ week: "2026-01-01", units: 1 }] },
    { partial: "slices", kpis: { totalValue: 10 }, topOh: [{ prod: "A", value: 5 }], catalogs: { ranks: ["A"] } }
  );
  assert.equal(merged.partial, "full");
  assert.equal(merged.kpis.totalValue, 10);
  assert.equal(merged.topOh[0].prod, "A");
  assert.equal(merged.catalogs.ranks[0], "A");
});

test("mergeCoreSlices keeps slices when core arrives second", function () {
  const slicesFirst = mergeCoreSlices(null, { partial: "slices", topOh: [{ prod: "B" }] });
  const merged = mergeCoreSlices(slicesFirst, { partial: "core", kpis: { totalValue: 9 } });
  assert.equal(merged.kpis.totalValue, 9);
  assert.equal(merged.topOh[0].prod, "B");
  assert.equal(merged.partial, "full");
});

test("slices start shortly after core so first paint is not a waterfall", function () {
  assert.equal(DASH_SLICES_START_DELAY_MS, 250);
});
