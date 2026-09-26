import test from "node:test";
import assert from "node:assert/strict";
import {
  applyGroupDefaultHrefs,
  firstReportInGroup,
  groupHasChoices,
  groupReportFromPath,
  reportsInGroup,
  resolveGroupDefault,
} from "./catalog";

const ALL = { isMaster: false, allowedTabs: null as string[] | null };
const INVOICE_ONLY = { isMaster: false, allowedTabs: ["invoice-dash"] };
const GL_ONLY = { isMaster: false, allowedTabs: ["gl-dash"] };
const SALESMAN_INVOICE = { isMaster: false, allowedTabs: ["invoice-dash", "returns-dash"] };

test("invoice-dash first report is Overview (today's default)", function () {
  const first = firstReportInGroup("invoice-dash");
  assert.ok(first);
  assert.equal(first && first.reportKey, "overview");
  assert.equal(first && first.href, "/invoice-dash/overview");
  assert.equal(groupHasChoices("invoice-dash"), true);
});

test("no stored choice falls back to the first report", function () {
  const decided = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: null,
    access: ALL,
  });
  assert.equal(decided.href, "/invoice-dash/overview");
  assert.equal(decided.reportKey, null);
  assert.equal(decided.stale, false);
});

test("a stored invoice report opens that report", function () {
  const decided = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: "margin",
    access: ALL,
  });
  assert.equal(decided.href, "/invoice-dash/margin");
  assert.equal(decided.reportKey, "margin");
  assert.equal(decided.stale, false);
});

test("missing or unknown stored report falls back to first and is stale", function () {
  const missing = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: "does-not-exist",
    access: ALL,
  });
  assert.equal(missing.href, "/invoice-dash/overview");
  assert.equal(missing.stale, true);
  assert.equal(missing.reportKey, null);
});

test("disallowed group does not open a stored report (fail closed)", function () {
  const decided = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: "margin",
    access: GL_ONLY,
  });
  assert.equal(decided.href, "/no-access");
  assert.equal(decided.reportKey, null);
  assert.equal(decided.stale, false);
});

test("works for every nav group, not just Invoice", function () {
  const gl = resolveGroupDefault({
    groupKey: "gl-dash",
    storedReportKey: "cash-flow",
    access: ALL,
  });
  assert.equal(gl.href, "/gl-dash/cash-flow");
  assert.equal(gl.reportKey, "cash-flow");

  const returns = resolveGroupDefault({
    groupKey: "returns-dash",
    storedReportKey: "customers",
    access: ALL,
  });
  assert.equal(returns.href, "/returns-dash/customers");

  const nested = resolveGroupDefault({
    groupKey: "gl-dash",
    storedReportKey: "statements/pl",
    access: ALL,
  });
  assert.equal(nested.href, "/gl-dash/statements/pl");

  assert.equal(firstReportInGroup("gl-dash")?.href, "/gl-dash/overview");
  assert.equal(firstReportInGroup("returns-dash")?.href, "/returns-dash/overview");
  assert.ok(reportsInGroup("inventory-dash").length > 1);
  assert.ok(reportsInGroup("open-order-dash").length > 1);
});

test("salesman / tab grants cannot pick a report outside allowed groups", function () {
  const ok = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: "freight",
    access: SALESMAN_INVOICE,
  });
  assert.equal(ok.href, "/invoice-dash/freight");

  const blocked = resolveGroupDefault({
    groupKey: "gl-dash",
    storedReportKey: "overview",
    access: SALESMAN_INVOICE,
  });
  assert.equal(blocked.href, "/no-access");

  const invoiceOnly = resolveGroupDefault({
    groupKey: "invoice-dash",
    storedReportKey: "margin",
    access: INVOICE_ONLY,
  });
  assert.equal(invoiceOnly.href, "/invoice-dash/margin");
});

test("groupReportFromPath matches report pages including nested paths", function () {
  const overview = groupReportFromPath("/invoice-dash/overview");
  assert.equal(overview && overview.groupKey, "invoice-dash");
  assert.equal(overview && overview.reportKey, "overview");

  const leak = groupReportFromPath("/invoice-dash/margin-leak");
  assert.equal(leak && leak.reportKey, "margin-leak");

  const pl = groupReportFromPath("/gl-dash/statements/pl");
  assert.equal(pl && pl.groupKey, "gl-dash");
  assert.equal(pl && pl.reportKey, "statements/pl");

  assert.equal(groupReportFromPath("/"), null);
  assert.equal(groupReportFromPath("/crm/accounts"), null);
  assert.equal(groupReportFromPath("/invoice-dash/drilldown"), null);
});

test("applyGroupDefaultHrefs overlays only groups that have a resolved href", function () {
  const tiles = [
    { id: "invoice-dash", href: "/invoice-dash/overview" },
    { id: "gl-dash", href: "/gl-dash/overview" },
  ];
  const next = applyGroupDefaultHrefs(tiles, { "invoice-dash": "/invoice-dash/margin" });
  assert.equal(next[0].href, "/invoice-dash/margin");
  assert.equal(next[1].href, "/gl-dash/overview");
});
