import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { executiveOverviewLoadMode, shouldJoinInvoiceHForAr } from "./executiveOverviewMode";
import { NTE_READ_INDEX_SQL, nteInvoiceHHasTenantDateIndexSql } from "./nteReadIndexes";

test("executiveOverviewLoadMode reads core and slices flags", function () {
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("skipNarrative=1")), "full");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("core=1")), "core");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("slices=1")), "slices");
  assert.equal(executiveOverviewLoadMode(new URLSearchParams("core=1&slices=1")), "core");
});

test("AR skips invoice_h join unless a salesman filter is set", function () {
  assert.equal(shouldJoinInvoiceHForAr(null), false);
  assert.equal(shouldJoinInvoiceHForAr(""), false);
  assert.equal(shouldJoinInvoiceHForAr("Lee"), true);
});

test("read indexes cover nte_invoice_h tenant + inv_date without SELECT *", function () {
  assert.equal(nteInvoiceHHasTenantDateIndexSql(), true);
  const joined = NTE_READ_INDEX_SQL.join("\n");
  assert.equal(joined.indexOf("nte_invoice_h_tenant_invoice_num_idx") >= 0, true);
  assert.equal(joined.indexOf("SELECT *") >= 0, false);
  assert.equal(joined.indexOf("((inv_date)::date)") >= 0, true);
});

test("Morning Brief invoice queries cast text inv_date to date before comparing", function () {
  const src = readFileSync(fileURLToPath(new URL("./executiveOverview.ts", import.meta.url)), "utf8");
  assert.equal(src.indexOf("h.inv_date::date >=") >= 0, true);
  assert.equal(src.indexOf("h.inv_date::date <") >= 0, true);
  assert.equal(/\bh\.inv_date\s*>=/.test(src), false);
  assert.equal(/\bh\.inv_date\s*</.test(src), false);
});
