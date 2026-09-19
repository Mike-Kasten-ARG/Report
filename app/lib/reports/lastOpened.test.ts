import test from "node:test";
import assert from "node:assert/strict";
import { compareLastOpened } from "./lastOpened";
import { DASHBOARD_OPENED_STORAGE_KEY, REPORT_OPENED_STORAGE_KEY } from "../builderOpens/types";

test("compareLastOpened prefers explicit server lastOpenedAt", function () {
  const older = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const newer = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const cmp = compareLastOpened(
    older,
    "2026-09-01T00:00:00.000Z",
    newer,
    "2026-09-02T00:00:00.000Z",
    "2026-09-10T00:00:00.000Z",
    "2026-09-03T00:00:00.000Z"
  );
  assert.ok(cmp < 0);
});

test("localStorage keys stay stable for fall-forward", function () {
  assert.equal(REPORT_OPENED_STORAGE_KEY, "mcubed.report-opened.v1");
  assert.equal(DASHBOARD_OPENED_STORAGE_KEY, "mcubed.dashboard-opened.v1");
});
