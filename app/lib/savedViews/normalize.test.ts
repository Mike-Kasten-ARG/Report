import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePageSize,
  normalizeSavedView,
  normalizeSavedViews,
  tableViewsStorageKey,
} from "./normalize";
import { TABLE_VIEWS_STORAGE_PREFIX } from "./types";

test("saved view payload matches the DataTable localStorage shape", function () {
  const view = normalizeSavedView({
    name: "  Open AR  ",
    hiddenKeys: ["rank", "rank", ""],
    sortKey: "amt",
    sortDir: "desc",
    pageSize: 50,
    q: "acme",
  });
  assert.ok(view);
  assert.equal(view && view.name, "Open AR");
  assert.deepEqual(view && view.hiddenKeys, ["rank"]);
  assert.equal(view && view.sortDir, "desc");
});

test("import from localStorage keys stays on mcubed.table-views.v1.", function () {
  assert.equal(tableViewsStorageKey("invoice-open"), TABLE_VIEWS_STORAGE_PREFIX + "invoice-open");
  const views = normalizeSavedViews([
    { name: "A", hiddenKeys: [], sortKey: null, sortDir: "asc", pageSize: 20, q: "" },
    { name: "a", hiddenKeys: ["x"], sortKey: null, sortDir: "asc", pageSize: 20, q: "" },
    { name: "   " },
    { name: "B", hidden_keys: ["id"], sort_key: "name", sort_dir: "desc", page_size: 10, q: "q" },
  ]);
  assert.equal(views.length, 2);
  assert.equal(views[0].name, "A");
  assert.equal(views[1].name, "B");
  assert.deepEqual(views[1].hiddenKeys, ["id"]);
});

test("page size stays in the same band as DataTable", function () {
  assert.equal(normalizePageSize(3), 5);
  assert.equal(normalizePageSize(500), 200);
});
