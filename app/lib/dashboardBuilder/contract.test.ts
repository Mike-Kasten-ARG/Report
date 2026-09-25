import test from "node:test";
import assert from "node:assert/strict";
import { parseLastOpenedPayload } from "../dashboards/lastOpenedRead";
import {
  CONTRACT_LAST_OPENED_TABLE,
  CONTRACT_SAVED_VIEWS_TABLE,
  DASHBOARD_BUILDER_HOME_SCREEN_PATH,
  DASHBOARD_BUILDER_LAST_OPENED_PATH,
  DASHBOARD_BUILDER_SAVED_VIEWS_PATH,
  FOUND_OPENED_STORAGE_KEYS,
  FOUND_SAVED_VIEW_STORAGE_PREFIX,
  LEGACY_DASHBOARD_OPENED_KEYS,
  LEGACY_DASHBOARD_SAVED_VIEW_KEYS,
  lastOpenedResponse,
  parseOpenedLegacyMaps,
  parseSavedViewWrite,
  requireDashboardId,
  savedViewToContract,
} from "./contract";

test("contract names map to existing stores, not a second table system", function () {
  assert.equal(CONTRACT_LAST_OPENED_TABLE, "dashboard_last_opened");
  assert.equal(CONTRACT_SAVED_VIEWS_TABLE, "dashboard_saved_views");
  assert.equal(DASHBOARD_BUILDER_LAST_OPENED_PATH, "/api/dashboard-builder/last-opened");
  assert.equal(DASHBOARD_BUILDER_SAVED_VIEWS_PATH, "/api/dashboard-builder/saved-views");
  assert.equal(DASHBOARD_BUILDER_HOME_SCREEN_PATH, "/api/dashboard-builder/home-screen");
  assert.deepEqual(FOUND_OPENED_STORAGE_KEYS.slice(), ["mcubed.dashboard-opened.v1"]);
  assert.equal(FOUND_SAVED_VIEW_STORAGE_PREFIX, "mcubed.table-views.v1.");
  assert.ok(LEGACY_DASHBOARD_OPENED_KEYS.indexOf("askmike.dashboard.lastOpened") >= 0);
  assert.ok(LEGACY_DASHBOARD_SAVED_VIEW_KEYS.indexOf("dashboardBuilder.savedViews") >= 0);
});

test("GET last-opened payload is readable by Coder 5 parseLastOpenedPayload", function () {
  const payload = lastOpenedResponse([
    { kind: "dashboard", itemId: "11111111-1111-4111-8111-111111111111", openedAt: "2026-09-19T00:00:00.000Z" },
  ]);
  assert.deepEqual(parseLastOpenedPayload(payload), {
    "11111111-1111-4111-8111-111111111111": "2026-09-19T00:00:00.000Z",
  });
  assert.equal(payload.opens[0].dashboardId, "11111111-1111-4111-8111-111111111111");
});

test("POST last-opened accepts dashboardId", function () {
  assert.equal(
    requireDashboardId({ dashboardId: "11111111-1111-4111-8111-111111111111" }),
    "11111111-1111-4111-8111-111111111111"
  );
  assert.throws(function () {
    requireDashboardId({ dashboardId: "nope" });
  }, /dashboardId must/);
});

test("saved-view contract wraps mike_table_views rows", function () {
  const row = savedViewToContract({
    id: "22222222-2222-4222-8222-222222222222",
    viewId: "11111111-1111-4111-8111-111111111111",
    name: "Open invoices",
    hiddenKeys: ["id"],
    sortKey: "name",
    sortDir: "asc",
    pageSize: 20,
    q: "",
    createdAt: "2026-09-19T00:00:00.000Z",
    updatedAt: "2026-09-19T00:00:00.000Z",
  });
  assert.equal(row.dashboardId, "11111111-1111-4111-8111-111111111111");
  assert.equal(row.name, "Open invoices");
  assert.deepEqual(row.config.hiddenKeys, ["id"]);

  const parsed = parseSavedViewWrite({
    dashboardId: "11111111-1111-4111-8111-111111111111",
    name: "Mine",
    config: { hiddenKeys: ["sku"], sortDir: "desc", pageSize: 50, q: "acme" },
  });
  assert.equal(parsed.viewId, "11111111-1111-4111-8111-111111111111");
  assert.equal(parsed.view.name, "Mine");
  assert.equal(parsed.view.sortDir, "desc");
  assert.equal(parsed.view.pageSize, 50);
});

test("legacy last-opened maps merge newest timestamp", function () {
  const map = parseOpenedLegacyMaps({
    a: { "11111111-1111-4111-8111-111111111111": "2026-01-01T00:00:00.000Z" },
    b: { "11111111-1111-4111-8111-111111111111": "2026-02-01T00:00:00.000Z" },
  });
  assert.equal(map["11111111-1111-4111-8111-111111111111"], "2026-02-01T00:00:00.000Z");
});
