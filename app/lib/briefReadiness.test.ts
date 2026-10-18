import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRIEF_REASSURING_PLACEHOLDERS,
  briefSectionReady,
  briefSectionState,
  emptyExceptionsIsPending,
  isBriefCacheable,
  isReassuringPlaceholder,
  markPartialBriefSections,
  mergeBriefSections,
  pickCoreMoneyFields,
  sanitizePartialBrief,
} from "./briefReadiness";
test("core chrome-first zeros and empty lists are pending, not reassuring", function () {
  const core = sanitizePartialBrief({
    partial: "core",
    ytd: 23_060_000,
    ar: 7_900_000,
    arOverdue: 0,
    arOverduePct: 0,
    exceptions: [],
    health: "Healthy",
    mikeBrief: { health: "Healthy", headline: "Healthy. 100% ahead.", drivers: ["100% ahead"], actions: [], text: "Healthy" },
    ytdVsLytdPct: 1,
  });
  assert.equal(briefSectionState(core, "arOverdue"), "pending");
  assert.equal(briefSectionState(core, "exceptions"), "pending");
  assert.equal(briefSectionState(core, "growth"), "pending");
  assert.equal(briefSectionState(core, "health"), "pending");
  assert.equal(briefSectionState(core, "forecasts"), "pending");
  assert.equal(core.arOverdue, null);
  assert.equal(core.exceptionsReady, false);
  assert.equal(emptyExceptionsIsPending(core, { filling: true }), true);
  assert.equal(core.health === "Healthy", false);
  assert.equal(isBriefCacheable(core), false);
});

test("ready overdue $0 is allowed — missing overdue is not shown as $0", function () {
  const readyZero = markPartialBriefSections(
    { partial: "core", ar: 100, arOverdue: 0, arOverduePct: 0, arOverdueReady: true, exceptions: [] },
    "core",
    true
  );
  assert.equal(briefSectionReady(readyZero, "arOverdue"), true);
  assert.equal(readyZero.arOverdue, 0);
  const missing = sanitizePartialBrief({ partial: "core", ar: 100, arOverdue: 0, exceptions: [] });
  assert.equal(briefSectionReady(missing, "arOverdue"), false);
  assert.equal(missing.arOverdue, null);
});

test("growth 100% ahead from missing LYTD stays pending", function () {
  const core = sanitizePartialBrief({ partial: "core", ytd: 100, ytdVsLytdPct: 1, exceptions: [] });
  assert.equal(briefSectionState(core, "growth"), "pending");
  assert.equal(core.ytdVsLytdPct, null);
  const filled = markPartialBriefSections({ partial: "slices", lytd: 85, ytd: 100, ytdVsLytdPct: 0.176 }, "slices");
  assert.equal(briefSectionReady(filled, "growth"), true);
});

test("slices failure is an error/unavailable state, not No exceptions", function () {
  const core = sanitizePartialBrief({ partial: "core", ytd: 10, exceptions: [] });
  assert.equal(briefSectionState(core, "exceptions", { filling: false, slicesFailed: true }), "error");
  assert.equal(briefSectionState(core, "forecasts", { filling: false, slicesFailed: true }), "unavailable");
  assert.equal(isReassuringPlaceholder("No exceptions on the books right now."), true);
  assert.equal(isReassuringPlaceholder("No forecast signal from the current books."), true);
  assert.equal(isReassuringPlaceholder("100% ahead"), true);
  assert.equal(isReassuringPlaceholder("$0 overdue (0.0%)"), true);
  assert.ok(BRIEF_REASSURING_PLACEHOLDERS.length >= 5);
});

test("cached core-only payload stays pending so refresh cannot print No exceptions", function () {
  const cachedCore = sanitizePartialBrief({
    partial: "core",
    ytd: 23_060_000,
    ar: 7_900_000,
    arOverdue: 0,
    exceptions: [],
    health: "Unscored",
    mikeSays: "No single fire on the exception list.",
  });
  assert.equal(briefSectionState(cachedCore, "exceptions", { filling: true }), "pending");
  assert.equal(emptyExceptionsIsPending(cachedCore, { filling: true }), true);
  assert.equal(isBriefCacheable(cachedCore), false);
  const money = pickCoreMoneyFields(cachedCore);
  assert.equal("exceptions" in money, false);
  assert.equal("health" in money, false);
});

test("mergeBrief sections: slices ready wins over core pending", function () {
  const merged = mergeBriefSections(
    { sections: { exceptions: "pending", arOverdue: "ready", growth: "pending" } },
    { sections: { exceptions: "ready", growth: "ready", forecasts: "ready" } }
  );
  assert.equal(merged.exceptions, "ready");
  assert.equal(merged.growth, "ready");
  assert.equal(merged.arOverdue, "ready");
  assert.equal(merged.forecasts, "ready");
});
