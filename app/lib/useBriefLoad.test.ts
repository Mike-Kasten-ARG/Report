import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeBrief, progressiveBriefUrls, withSkipNarrative } from "./useBriefLoad";

test("withSkipNarrative adds the flag to an empty query", function () {
  assert.equal(withSkipNarrative(""), "?skipNarrative=1");
});

test("withSkipNarrative appends to an existing query", function () {
  assert.equal(withSkipNarrative("?salesman=Lee"), "?salesman=Lee&skipNarrative=1");
});

test("withSkipNarrative does not duplicate the flag", function () {
  assert.equal(withSkipNarrative("?skipNarrative=1"), "?skipNarrative=1");
});

test("progressiveBriefUrls always splits core then slices and skips LLM", function () {
  assert.deepEqual(progressiveBriefUrls(""), {
    core: "/api/executive-overview?skipNarrative=1&core=1",
    slices: "/api/executive-overview?skipNarrative=1&slices=1",
  });
  assert.deepEqual(progressiveBriefUrls("?year=2026"), {
    core: "/api/executive-overview?year=2026&skipNarrative=1&core=1",
    slices: "/api/executive-overview?year=2026&skipNarrative=1&slices=1",
  });
});

test("mergeBrief overlays slices onto core without dropping KPIs", function () {
  const merged = mergeBrief(
    { ytd: 100, partial: "core", exceptions: [{ id: "ytd" }] },
    { partial: "slices", fillRate: 0.95, exceptions: [{ id: "ytd" }, { id: "ops-fill" }], predictionGroups: [{ type: "stockout" }] }
  );
  assert.equal(merged.ytd, 100);
  assert.equal(merged.fillRate, 0.95);
  assert.equal(merged.partial, "full");
  assert.equal(merged.exceptions.length, 2);
  assert.equal(merged.predictionGroups.length, 1);
});
