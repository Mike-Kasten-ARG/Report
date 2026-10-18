import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  companyCollectionsFromPosition,
  customerCollectionsFromRows,
} from "./cash";
import type { OpenArPosition } from "../openArOverdue";

const READY: Extract<OpenArPosition, { ready: true }> = {
  ready: true,
  ar: 7900000,
  arOverdue: 5670000,
  arOverduePct: 0.717,
  overduePctPoints: 71.7,
  invoices: 5170,
  overdueInvoices: 4079,
  error: null,
};

test("large overdue share from the shared loader yields a company collections warning", function () {
  const warning = companyCollectionsFromPosition(READY, "/ar-ap-dash/open?overdue=1");
  assert.ok(warning);
  assert.equal(warning.type, "collections");
  assert.equal(warning.subject && warning.subject.kind, "ledger");
  assert.equal(warning.metrics && warning.metrics.overdue, 5670000);
  assert.match(warning.forecast, /past due/);
  assert.match(warning.forecast, /72%|71\.7%/);
  assert.equal(warning.insufficientData, false);
});

test("shared overdue still warns when customer acceleration rows are missing", function () {
  const company = companyCollectionsFromPosition(READY, "/ar-ap-dash/open?overdue=1");
  const customers = customerCollectionsFromRows([], function () {
    return "/ar-ap-dash/open";
  });
  assert.ok(company);
  assert.equal(customers.length, 0);
  const items = [company].concat(customers);
  assert.equal(items.length, 1);
  assert.equal(items[0].subject && items[0].subject.key, "open-ar");
});

test("predict path builds the company warning before the customer query and keeps it on failure", function () {
  const cash = readFileSync(join(process.cwd(), "app/lib/predictive/cash.ts"), "utf8");
  const run = readFileSync(join(process.cwd(), "app/lib/predictive/run.ts"), "utf8");
  const companyAt = cash.indexOf("companyCollectionsFromPosition(position, openHref)");
  const queryAt = cash.indexOf("const rows = await sql`");
  assert.ok(companyAt > 0 && queryAt > companyAt);
  assert.match(cash, /Company warning from the shared overdue source still stands/);
  assert.match(run, /loadOpenArPosition/);
  assert.match(run, /companyCollectionsFromPosition\(position, fallbackHref\)/);
});

test("unavailable is only for a missing shared overdue position", function () {
  assert.equal(
    companyCollectionsFromPosition(
      { ready: false, ar: null, arOverdue: null, arOverduePct: null, overduePctPoints: null, invoices: null, overdueInvoices: null, error: "timeout" },
      "/ar-ap-dash/open"
    ),
    null
  );
  assert.equal(
    companyCollectionsFromPosition(
      { ...READY, arOverdue: 0, arOverduePct: 0, overduePctPoints: 0 },
      "/ar-ap-dash/open"
    ),
    null
  );
});
