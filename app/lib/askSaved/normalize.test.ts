import test from "node:test";
import assert from "node:assert/strict";
import {
  askUiFromMode,
  compareSavedPrompts,
  isPredictMode,
  modeFromAskUi,
  normalizeMode,
  normalizeName,
  normalizePrompt,
  requirePrompt,
  sortSavedPrompts,
} from "./normalize";

test("mode aliases collapse to normal | Predict", function () {
  assert.equal(normalizeMode("normal"), "normal");
  assert.equal(normalizeMode("ask"), "normal");
  assert.equal(normalizeMode(""), "normal");
  assert.equal(normalizeMode(null), "normal");
  assert.equal(normalizeMode("Predict"), "Predict");
  assert.equal(normalizeMode("predict"), "Predict");
  assert.equal(normalizeMode("PREDICT"), "Predict");
  assert.equal(isPredictMode("Predict"), true);
  assert.equal(isPredictMode("normal"), false);
  assert.equal(modeFromAskUi("predict"), "Predict");
  assert.equal(modeFromAskUi("ask"), "normal");
  assert.equal(askUiFromMode("Predict"), "predict");
  assert.equal(askUiFromMode("normal"), "ask");
});

test("name falls back to prompt snippet", function () {
  assert.equal(normalizeName("  YTD GP%  "), "YTD GP%");
  assert.equal(normalizeName("   ", "which SKUs will stock out?"), "which SKUs will stock out?");
  assert.equal(normalizeName("", ""), "Untitled prompt");
  assert.equal(normalizeName("x".repeat(120)).length, 80);
});

test("prompt is required and capped", function () {
  assert.equal(normalizePrompt("  hello  "), "hello");
  assert.equal(normalizePrompt("a".repeat(5000)).length, 4000);
  assert.throws(function () {
    requirePrompt("   ");
  }, /required/i);
});

test("list order is pinned then recent last-used", function () {
  const items = [
    { id: "old", pinned: false, lastUsedAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
    { id: "pin-old", pinned: true, lastUsedAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" },
    { id: "fresh", pinned: false, lastUsedAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-01-15T00:00:00.000Z" },
    { id: "pin-new", pinned: true, lastUsedAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  ];
  const sorted = sortSavedPrompts(items);
  assert.deepEqual(
    sorted.map(function (row) {
      return row.id;
    }),
    ["pin-new", "pin-old", "fresh", "old"]
  );
  assert.ok(compareSavedPrompts(items[3], items[1]) < 0);
});
