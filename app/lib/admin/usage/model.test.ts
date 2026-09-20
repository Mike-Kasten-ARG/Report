import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  biUsageCategory,
  buildUsageReport,
  clampUsageDays,
  collectionsUsageCategory,
  crmUsageCategory,
  fillUsageSeries,
  parseUsageProduct,
  productEnabledFor,
  productForAuditAction,
  resolveUsageTenantId,
  usageRange,
} from "./model";
import { USAGE_REPORT_API, USAGE_REPORT_HREF } from "./index";

const here = join(process.cwd(), "app/lib/admin/usage");

function tenants() {
  return [
    { id: "11111111-1111-1111-1111-111111111111", name: "Hermes", companyTag: "yb", productEnabled: true },
    { id: "22222222-2222-2222-2222-222222222222", name: "Midwest", companyTag: "mg", productEnabled: true },
    { id: "33333333-3333-3333-3333-333333333333", name: "Idle Co", companyTag: "idle", productEnabled: true },
    { id: "44444444-4444-4444-4444-444444444444", name: "No CRM", companyTag: "nocrm", productEnabled: false },
  ];
}

test("usage product and days parsers stay conservative", function () {
  assert.equal(parseUsageProduct("crm"), "crm");
  assert.equal(parseUsageProduct("collections"), "collections");
  assert.equal(parseUsageProduct("nope"), "bi");
  assert.equal(clampUsageDays(7), 7);
  assert.equal(clampUsageDays(90), 90);
  assert.equal(clampUsageDays("30"), 30);
  assert.equal(clampUsageDays(12), 30);
});

test("audit actions map to the product that wrote them", function () {
  assert.equal(productForAuditAction("export.gl_statement"), "bi");
  assert.equal(productForAuditAction("ask.saved.create"), "bi");
  assert.equal(productForAuditAction("collections.promise.create"), "collections");
  assert.equal(productForAuditAction("crm.activity.note.create"), "crm");
  assert.equal(biUsageCategory("export.drilldown"), "exports");
  assert.equal(biUsageCategory("report.create"), "reports");
  assert.equal(biUsageCategory("ask.schedule.send"), "ask");
  assert.equal(collectionsUsageCategory("collections.letter.email"), "letters");
  assert.equal(crmUsageCategory("opportunity.created"), "opportunities");
});

test("tenant keys resolve uuid or company tag", function () {
  const list = tenants();
  assert.equal(resolveUsageTenantId("yb", list), list[0].id);
  assert.equal(resolveUsageTenantId("YB", list), list[0].id);
  assert.equal(resolveUsageTenantId(list[1].id, list), list[1].id);
  assert.equal(resolveUsageTenantId("missing", list), null);
});

test("buildUsageReport rolls up events, fills days, and keeps zero-usage entitled tenants", function () {
  const now = new Date("2026-09-20T15:00:00.000Z");
  const report = buildUsageReport({
    product: "bi",
    days: 7,
    now: now,
    tenants: tenants(),
    sources: [{ id: "audit_events", label: "Workspace audit trail", available: true }],
    events: [
      {
        tenantKey: "yb",
        actorKey: "u1",
        at: "2026-09-18T12:00:00.000Z",
        category: "exports",
        label: "Exports",
        weight: 3,
      },
      {
        tenantKey: "22222222-2222-2222-2222-222222222222",
        actorKey: "u2",
        at: "2026-09-19T08:00:00.000Z",
        category: "ask",
        label: "Ask Mike",
      },
      {
        tenantKey: "yb",
        actorKey: "u1",
        at: "2026-09-01T12:00:00.000Z",
        category: "exports",
        label: "Exports",
      },
    ],
  });
  assert.equal(report.productLabel, "Ask Mike BI");
  assert.equal(report.from, "2026-09-14");
  assert.equal(report.to, "2026-09-20");
  assert.equal(report.empty, false);
  assert.equal(report.insufficient, false);
  assert.equal(report.summary.totalEvents, 4);
  assert.equal(report.summary.uniqueActors, 2);
  assert.equal(report.summary.tenantsWithUsage, 2);
  assert.equal(report.tenants[0].displayLabel, "Y&B");
  assert.equal(report.tenants[0].events, 3);
  assert.equal(report.tenants[0].metrics.exports, 3);
  assert.equal(report.tenants[1].displayLabel, "Midwest");
  assert.equal(report.tenants[2].displayLabel, "Idle Co");
  assert.equal(report.tenants[2].events, 0);
  const idleOff = report.tenants.filter(function (row) {
    return row.companyTag === "nocrm";
  });
  assert.equal(idleOff.length, 0);
  assert.equal(report.series.length, 7);
  assert.equal(report.series[4].date, "2026-09-18");
  assert.equal(report.series[4].events, 3);
});

test("empty and insufficient states are explicit", function () {
  const empty = buildUsageReport({
    product: "crm",
    days: 30,
    now: new Date("2026-09-20T00:00:00.000Z"),
    tenants: tenants().slice(0, 1),
    events: [],
    sources: [{ id: "crm_audit_events", label: "CRM create / close log", available: true }],
  });
  assert.equal(empty.empty, true);
  assert.equal(empty.productLabel, "Ask Mike CRM");
  assert.equal(empty.tenants.length, 1);
  const short = buildUsageReport({
    product: "collections",
    days: 30,
    now: new Date("2026-09-20T00:00:00.000Z"),
    tenants: [],
    events: [],
    sources: [
      { id: "audit_events_collections", label: "Collections audit trail", available: false, error: "permission denied" },
    ],
  });
  assert.equal(short.empty, true);
  assert.equal(short.insufficient, true);
  assert.equal(short.productLabel, "Ask Mike Collections");
});

test("fillUsageSeries includes zero days", function () {
  const series = fillUsageSeries("2026-09-18", "2026-09-20", { "2026-09-19": 4 });
  assert.deepEqual(series, [
    { date: "2026-09-18", events: 0 },
    { date: "2026-09-19", events: 4 },
    { date: "2026-09-20", events: 0 },
  ]);
});

test("productEnabledFor defaults missing flags to BI only", function () {
  assert.equal(productEnabledFor("bi", null), true);
  assert.equal(productEnabledFor("crm", null), false);
  assert.equal(productEnabledFor("collections", { bi: true, crm: true, collections: false }), false);
});

test("usageRange is inclusive of today", function () {
  const range = usageRange(7, new Date("2026-09-20T18:00:00.000Z"));
  assert.equal(range.from, "2026-09-14");
  assert.equal(range.to, "2026-09-20");
});

test("load and route never ALTER NTE_* and stay master-gated", function () {
  const load = readFileSync(join(here, "load.ts"), "utf8");
  const route = readFileSync(join(process.cwd(), "app/api/admin/usage/route.ts"), "utf8");
  const page = readFileSync(join(process.cwd(), "app/admin/usage/page.tsx"), "utf8");
  assert.doesNotMatch(load, /ALTER\s+TABLE/i);
  assert.doesNotMatch(load, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS/i);
  assert.match(route, /requireAskMikeAdminApi/);
  assert.match(page, /requireAskMikeAdminPage/);
  assert.equal(USAGE_REPORT_HREF, "/admin/usage");
  assert.equal(USAGE_REPORT_API, "/api/admin/usage");
});
