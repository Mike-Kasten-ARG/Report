import test from "node:test";
import assert from "node:assert/strict";
import { dashboardPayload } from "./payload";
import { buildTenantScope } from "../tenant-scope";
import {
  MOM_LOCKED_REASON,
  applyLockedMomDashboard,
  applyMomReadScope,
  applyRepScopedArDashboard,
  lockMomKpis,
  momScopeIsSalesmanRestricted,
  momScopeTenantIsForced,
  momSectionCanRepScope,
} from "./scope";
import type { MomFrozenKpis, MomSnapshotRow } from "./types";

const COMPANY_CUSTOMER = "Other Rep Customer";
const OWN_CUSTOMER = "My Book Customer";

function companyKpis(): MomFrozenKpis {
  return {
    version: 1,
    asOf: null,
    cards: [
      { key: "openBalance", label: "Balance due", value: 999999, format: "money", group: "Open AR" },
      { key: "overdueAmt", label: "Overdue $", value: 888888, format: "money", group: "Open AR" },
    ],
    highlights: [{ name: COMPANY_CUSTOMER, value: 888888, format: "money" }],
  };
}

function liveKpis(): MomFrozenKpis {
  return {
    version: 1,
    asOf: null,
    cards: [
      { key: "openBalance", label: "Balance due", value: 1200, format: "money", group: "Open AR" },
      { key: "overdueAmt", label: "Overdue $", value: 400, format: "money", group: "Open AR" },
    ],
    highlights: [{ name: OWN_CUSTOMER, value: 400, format: "money" }],
  };
}

function snap(monthKey: string, section: "ar" | "ap" = "ar"): MomSnapshotRow {
  return {
    id: "snap-" + monthKey,
    tenantId: "11111111-1111-1111-1111-111111111111",
    section: section,
    monthKey: monthKey,
    capturedAt: monthKey + "-01T11:00:00.000Z",
    captureKind: "auto",
    asOf: "2026-01-01",
    kpis: companyKpis(),
    hasPreview: true,
  };
}

test("only AR MoM can be rep-scoped; AP and inventory lock", function () {
  assert.equal(momSectionCanRepScope("ar"), true);
  assert.equal(momSectionCanRepScope("ap"), false);
  assert.equal(momSectionCanRepScope("inventory"), false);
});

test("locked KPIs drop values, as-of, and customer highlights", function () {
  const locked = lockMomKpis(companyKpis());
  assert.equal(locked.asOf, null);
  assert.deepEqual(locked.highlights, []);
  assert.equal(locked.cards[0].value, null);
  assert.equal(locked.cards[0].locked, true);
  assert.equal(locked.cards[0].lockReason, MOM_LOCKED_REASON);
  const body = JSON.stringify(locked);
  assert.equal(body.indexOf(COMPANY_CUSTOMER), -1);
  assert.equal(body.indexOf("999999"), -1);
  assert.equal(body.indexOf("888888"), -1);
});

test("locked dashboard never returns company totals or names", function () {
  const now = new Date("2026-04-15T16:00:00.000Z");
  const payload = dashboardPayload({
    section: "ap",
    snapshots: [snap("2026-04", "ap"), snap("2026-03", "ap")],
    selectedMonth: "2026-04",
    now: now,
  });
  const locked = applyLockedMomDashboard(payload);
  assert.equal(locked.access, "locked");
  assert.equal(locked.lockReason, MOM_LOCKED_REASON);
  assert.equal(locked.canBackfill, false);
  const body = JSON.stringify(locked);
  assert.equal(body.indexOf(COMPANY_CUSTOMER), -1);
  assert.equal(body.indexOf("999999"), -1);
  assert.equal(locked.selected && locked.selected.kpis.cards[0].value, null);
  assert.equal(locked.selected && locked.selected.hasPreview, false);
  assert.equal(locked.prior && locked.prior.kpis.cards[0].value, null);
  assert.equal(locked.trend[0].points[0].value, null);
  assert.equal(locked.trend[0].points[0].locked, true);
});

test("rep-scoped AR current month uses live customers and totals; history locks", function () {
  const now = new Date("2026-04-15T16:00:00.000Z");
  const payload = dashboardPayload({
    section: "ar",
    snapshots: [snap("2026-04"), snap("2026-03")],
    selectedMonth: "2026-04",
    now: now,
  });
  const scoped = applyRepScopedArDashboard({ payload: payload, liveKpis: liveKpis() });
  assert.equal(scoped.access, "rep_scoped");
  assert.equal(scoped.canBackfill, false);
  assert.equal(scoped.selected && scoped.selected.kpis.highlights[0].name, OWN_CUSTOMER);
  assert.equal(scoped.selected && scoped.selected.kpis.cards[0].value, 1200);
  assert.equal(scoped.prior && scoped.prior.kpis.cards[0].value, null);
  assert.equal(scoped.prior && scoped.prior.kpis.highlights.length, 0);
  const currentPoint = scoped.trend[0].points.filter(function (pt) {
    return pt.monthKey === "2026-04";
  })[0];
  const priorPoint = scoped.trend[0].points.filter(function (pt) {
    return pt.monthKey === "2026-03";
  })[0];
  assert.equal(currentPoint.value, 1200);
  assert.equal(priorPoint.value, null);
  assert.equal(priorPoint.locked, true);
  const body = JSON.stringify(scoped);
  assert.equal(body.indexOf(COMPANY_CUSTOMER), -1);
  assert.equal(body.indexOf("999999"), -1);
  assert.ok(body.indexOf(OWN_CUSTOMER) >= 0);
});

test("combined tenant scope is restricted when any tenant is salesman-forced", function () {
  const mixed = buildTenantScope({
    tenants: [
      { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" },
      { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" },
    ],
    salesmanByTenant: { cpg: ["44"], bf: null },
    mode: "combined",
  });
  assert.equal(momScopeTenantIsForced(mixed, "cpg"), true);
  assert.equal(momScopeTenantIsForced(mixed, "bf"), false);
  assert.equal(momScopeIsSalesmanRestricted(mixed), true);

  const open = buildTenantScope({
    tenants: mixed.tenants,
    salesmanByTenant: { cpg: null, bf: null },
    mode: "combined",
  });
  assert.equal(momScopeIsSalesmanRestricted(open), false);
});

test("combined MoM locks when any tenant in the read set is restricted", async function () {
  const now = new Date("2026-04-15T16:00:00.000Z");
  const payload = Object.assign(
    dashboardPayload({
      section: "ar",
      snapshots: [snap("2026-04"), snap("2026-03")],
      selectedMonth: "2026-04",
      now: now,
    }),
    { combined: true as const, missingSnapshotTenants: [] as string[] }
  );
  const locked = await applyMomReadScope({
    request: new Request("http://local.test/api/mom/snapshots?section=ar"),
    tenant: null,
    section: "ar",
    payload: payload,
    tenantScope: buildTenantScope({
      tenants: [
        { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" },
        { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" },
      ],
      salesmanByTenant: { cpg: ["44"], bf: null },
      mode: "combined",
    }),
  });
  assert.equal(locked.access, "locked");
  assert.equal(locked.combined, true);
  assert.equal(locked.canBackfill, false);
  assert.equal(locked.selected && locked.selected.kpis.cards[0].value, null);
  assert.equal(JSON.stringify(locked).indexOf(COMPANY_CUSTOMER), -1);
});

test("unrestricted combined MoM keeps company totals", async function () {
  const now = new Date("2026-04-15T16:00:00.000Z");
  const payload = Object.assign(
    dashboardPayload({
      section: "ar",
      snapshots: [snap("2026-04"), snap("2026-03")],
      selectedMonth: "2026-04",
      now: now,
    }),
    { combined: true as const }
  );
  const open = await applyMomReadScope({
    request: new Request("http://local.test/api/mom/snapshots?section=ar"),
    tenant: null,
    section: "ar",
    payload: payload,
    tenantScope: buildTenantScope({
      tenants: [
        { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "CPG" },
        { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" },
      ],
      salesmanByTenant: { cpg: null, bf: null },
      mode: "combined",
    }),
  });
  assert.equal(open.access, undefined);
  assert.equal(open.combined, true);
  assert.equal(open.selected && open.selected.kpis.cards[0].value, 999999);
});
