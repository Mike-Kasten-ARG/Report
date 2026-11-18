/**
 * B12: AR/AP MoM snapshots on TenantScope.
 * Combined GET = sum of singles (cpg+bf). Single-tenant payload unchanged.
 * POST stays pick-one-tenant.
 */
import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { freezeArKpis } from "../../lib/mom/freeze";
import { MOM_SETUP_PUBLIC } from "../../lib/mom/schema";
import { setListMomSnapshotsForTests } from "../../lib/mom/store";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../lib/http/internalError";
import type { MomSnapshotRow } from "../../lib/mom/types";
import { PICK_ONE_TENANT, setTenantScopeReadersForTests } from "../../lib/tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

const snapshotsByTenant: Record<string, MomSnapshotRow[]> = {};
const listCalls: string[] = [];

function snap(tenantId: string, monthKey: string, balance: number, overdueAmt: number): MomSnapshotRow {
  return {
    id: tenantId + ":" + monthKey,
    tenantId: tenantId,
    section: "ar",
    monthKey: monthKey,
    capturedAt: "2026-04-01T00:00:00.000Z",
    captureKind: "auto",
    asOf: null,
    hasPreview: false,
    kpis: freezeArKpis(
      {
        kpis: {
          balance: balance,
          invoices: 2,
          discount: 0,
          overdueInvoices: 1,
          overdueAmt: overdueAmt,
          overduePct: balance ? (overdueAmt / balance) * 100 : 0,
        },
        overdue: [{ name: tenantId === CPG_ID ? "CPG Co" : "BF Co", total: overdueAmt }],
      },
      { kpis: { invoices: 4, paid: balance, onTimePct: tenantId === CPG_ID ? 50 : 100, discount: 0, dpo: 10 } }
    ),
  };
}

setListMomSnapshotsForTests(async function (tenantId: string) {
  listCalls.push(tenantId);
  return (snapshotsByTenant[tenantId] || []).slice();
});

function session(partial?: Record<string, unknown>) {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    ...partial,
  };
}

function installReaders(salesmanRows: Array<{ userId: string; tenantId: string; userType: "tenant_admin" | "salesman"; slsmanCodes: string[] }> = []) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return salesmanRows.slice();
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi"];
    },
  });
}

function useSession(user: ReturnType<typeof session>) {
  setSessionAuthForTests(async function () {
    return { user: user };
  });
}

function req(path: string, query = "", init?: RequestInit) {
  return new Request("http://local.test" + path + (query ? "?" + query : ""), init);
}

function card(data: any, key: string): number | null {
  const cards = data && data.selected && data.selected.kpis && data.selected.kpis.cards ? data.selected.kpis.cards : [];
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].key === key) return cards[i].value;
  }
  return null;
}

afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  listCalls.length = 0;
  snapshotsByTenant[CPG_ID] = [snap(CPG_ID, "2026-04", 100, 40)];
  snapshotsByTenant[BF_ID] = [snap(BF_ID, "2026-04", 50, 10)];
  setListMomSnapshotsForTests(async function (tenantId: string) {
    listCalls.push(tenantId);
    return (snapshotsByTenant[tenantId] || []).slice();
  });
});

after(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setListMomSnapshotsForTests(null);
});

snapshotsByTenant[CPG_ID] = [snap(CPG_ID, "2026-04", 100, 40)];
snapshotsByTenant[BF_ID] = [snap(BF_ID, "2026-04", 50, 10)];

test("combined AR MoM GET equals the sum of CPG and BF singles", async function () {
  installReaders();
  useSession(session());
  const route = await import("./snapshots/route");
  const combinedRes = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04"));
  assert.equal(combinedRes.status, 200);
  const combined = await combinedRes.json();
  assert.equal(combined.combined, true);
  assert.equal(combined.canBackfill, false);
  assert.equal(card(combined, "openBalance"), 150);
  assert.equal(card(combined, "overdueAmt"), 50);
  assert.equal(card(combined, "overduePct"), (50 / 150) * 100);
  assert.ok(listCalls.indexOf(CPG_ID) >= 0);
  assert.ok(listCalls.indexOf(BF_ID) >= 0);

  listCalls.length = 0;
  useSession(session({ tenantSelection: "cpg" }));
  const cpgRes = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=cpg"));
  const cpg = await cpgRes.json();
  assert.equal(cpgRes.status, 200);
  assert.equal(cpg.combined, undefined);
  assert.equal(card(cpg, "openBalance"), 100);
  assert.equal(card(cpg, "overduePct"), 40);
  assert.equal(cpg.selected.tenantId, CPG_ID);
  assert.equal(cpg.selected.kpis.highlights[0].tenant, undefined);

  useSession(session({ tenantSelection: "bf" }));
  const bfRes = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=bf"));
  const bf = await bfRes.json();
  assert.equal(card(bf, "openBalance"), 50);
  const cpgOpen = card(cpg, "openBalance");
  const bfOpen = card(bf, "openBalance");
  const cpgOverdue = card(cpg, "overdueAmt");
  const bfOverdue = card(bf, "overdueAmt");
  assert.ok(cpgOpen != null && bfOpen != null);
  assert.ok(cpgOverdue != null && bfOverdue != null);
  assert.equal(card(combined, "openBalance"), cpgOpen + bfOpen);
  assert.equal(card(combined, "overdueAmt"), cpgOverdue + bfOverdue);
});

test("combined MoM POST stays Pick one tenant", async function () {
  installReaders();
  useSession(session());
  const route = await import("./snapshots/route");
  const res = await route.POST(
    req("/api/mom/snapshots", "section=ar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ section: "ar" }),
    })
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, PICK_ONE_TENANT);
});

test("restricted salesman combined MoM GET is locked, not Pick one tenant", async function () {
  installReaders([
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
  ]);
  useSession(
    session({
      userType: "salesman",
      slsmanCodes: ["CT"],
      salesmanScope: { mode: "restricted" as const, userType: "salesman" as const, assignedCodes: ["CT"] },
    })
  );
  const route = await import("./snapshots/route");
  const res = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.error, undefined);
  assert.equal(body.access, "locked");
  assert.equal(body.lockReason, "Not available for your access level");
  assert.equal(body.canBackfill, false);
  assert.equal(body.combined, true);
  assert.equal(card(body, "openBalance"), null);
  assert.equal(card(body, "overdueAmt"), null);
  const dump = JSON.stringify(body);
  assert.equal(dump.indexOf("CPG Co"), -1);
  assert.equal(dump.indexOf("BF Co"), -1);
});

test("combined inventory MoM stays Pick one tenant", async function () {
  installReaders();
  useSession(session());
  const route = await import("./snapshots/route");
  const res = await route.GET(req("/api/mom/snapshots", "section=inventory&month=2026-04"));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, PICK_ONE_TENANT);
  assert.equal(listCalls.length, 0);
});

test("restricted salesman combined MoM preview is locked, not Pick one tenant", async function () {
  installReaders([
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
  ]);
  useSession(
    session({
      userType: "salesman",
      slsmanCodes: ["CT"],
      salesmanScope: { mode: "restricted" as const, userType: "salesman" as const, assignedCodes: ["CT"] },
    })
  );
  const route = await import("./snapshots/preview/route");
  const res = await route.GET(req("/api/mom/snapshots/preview", "section=ar&month=2026-04"));
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.locked, true);
  assert.equal(body.error, "Not available for your access level");
  assert.notEqual(body.error, PICK_ONE_TENANT);
});

test("JWT CPG restricted reading tenant=bf uses BF's unrestricted lock, not the CPG JWT", async function () {
  installReaders([
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
  ]);
  useSession(
    session({
      userType: "salesman",
      slsmanCodes: ["CT"],
      tenantSelection: CPG_ID,
      salesmanScope: { mode: "restricted" as const, userType: "salesman" as const, assignedCodes: ["CT"] },
    })
  );
  const route = await import("./snapshots/route");
  const bfRes = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=bf"));
  assert.equal(bfRes.status, 200);
  const bf = await bfRes.json();
  assert.equal(bf.access, undefined);
  assert.equal(bf.lockReason, undefined);
  assert.equal(card(bf, "openBalance"), 50);
  assert.equal(bf.selected.tenantId, BF_ID);

  const cpgRes = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=cpg"));
  assert.equal(cpgRes.status, 200);
  const cpg = await cpgRes.json();
  assert.ok(cpg.access === "locked" || cpg.access === "rep_scoped");
  assert.equal(cpg.canBackfill, false);
  if (cpg.access === "locked") {
    assert.equal(card(cpg, "openBalance"), null);
  }
});

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';

test("MoM GET SQL sentinel stays out of the 200 dbError body", async function () {
  installReaders();
  useSession(session({ tenantSelection: "cpg" }));
  setListMomSnapshotsForTests(async function () {
    throw new Error("TODO(backend): create public.mom_snapshots. " + SENTINEL);
  });
  const original = console.error;
  console.error = function () {};
  try {
    const route = await import("./snapshots/route");
    const res = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=cpg"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, MOM_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});

test("MoM GET raw SQL sentinel is a generic 500", async function () {
  installReaders();
  useSession(session({ tenantSelection: "cpg" }));
  setListMomSnapshotsForTests(async function () {
    throw new Error(SENTINEL);
  });
  const original = console.error;
  console.error = function () {};
  try {
    const route = await import("./snapshots/route");
    const res = await route.GET(req("/api/mom/snapshots", "section=ar&month=2026-04&tenant=cpg"));
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});
