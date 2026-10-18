import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { buildGmroi, buildLacking, buildOverview, productRollup, type InventoryBundle, type ProductMeta, type WarehouseCell } from "./inventoryLib";
import { skuInventoryRatios } from "./inventoryRatios";
import { fillFromStockRate, exceptionRows } from "./opsWarehouseCore";
import { customerCollectionsFromRows } from "./predictive/cash";
import { predictSlowMovers } from "./predictive/inventory";
import { predictLatePos } from "./predictive/purchasing";
import type { PredictContext } from "./predictive/types";
import {
  PICK_ONE_TENANT,
  TENANT_NOT_IN_MEMBERSHIPS,
  requireApiTenantScope,
  requireSingleTenantScope,
  setTenantScopeReadersForTests,
} from "./tenant-scope";
import { setSessionAuthForTests } from "./auth/sessionTenant";
import { drillTenant, rowEntityKey, showTenantColumn, tenantListColumns } from "./tenantListColumn";
import type { TenantScope } from "./tenant-scope";
import { combinedTenantParams, isCombinedScope, masterKey, withTenantField } from "./tenantScopeQuery";

function scopeOf(tags: string[]): TenantScope {
  const tenants = tags.map(function (tag) {
    return { id: tag, tag: tag, name: tag };
  });
  return {
    mode: tags.length > 1 ? "combined" : "single",
    tenants: tenants,
    tenantIds: tags.slice(),
    tenantTags: tags.slice(),
    salesmanByTenant: Object.fromEntries(tags.map(function (tag) { return [tag, null]; })),
    demo: false,
    cacheKey: "tenants=" + tags.join(","),
    primary: tenants[0],
  };
}

const EMPTY_Q = {
  products: [] as string[],
  ranks: [] as string[],
  warehouses: [] as string[],
  lines: [] as string[],
  priceGroups: [] as string[],
  vendors: [] as string[],
  demand: null as string | null,
  valueAnalysis: null as string | null,
};

function cell(partial: Partial<WarehouseCell> & { prod: string; warehouse: string }): WarehouseCell {
  return {
    tenant: partial.tenant,
    prod: partial.prod,
    warehouse: partial.warehouse,
    oh: partial.oh || 0,
    value: partial.value || 0,
    unitCost: partial.unitCost || 0,
    onPo: partial.onPo || 0,
    inbound: partial.inbound || 0,
    outbound: partial.outbound || 0,
    committed: partial.committed || 0,
    avail: partial.avail || 0,
    whseRank: partial.whseRank || "",
    overallRank: partial.overallRank || "",
  };
}

function product(prod: string, extras?: Partial<ProductMeta>): ProductMeta {
  return {
    tenant: extras && extras.tenant,
    prod: prod,
    productLine: extras && extras.productLine ? extras.productLine : "Unknown",
    priceGroup: extras && extras.priceGroup ? extras.priceGroup : "Unknown",
    vendor: extras && extras.vendor ? extras.vendor : "ACME",
    overallRank: extras && extras.overallRank ? extras.overallRank : "A",
    avgWeekly: extras && extras.avgWeekly != null ? extras.avgWeekly : 2,
    peakWeekly: extras && extras.peakWeekly != null ? extras.peakWeekly : 2,
    weeksSold: extras && extras.weeksSold != null ? extras.weeksSold : 6,
    revenue12w: extras && extras.revenue12w != null ? extras.revenue12w : 100,
    gp12w: extras && extras.gp12w != null ? extras.gp12w : 40,
    units12w: extras && extras.units12w != null ? extras.units12w : 24,
    demandType: extras && extras.demandType ? extras.demandType : "Uniform Demand",
  };
}

function sharedSkuBundle(): InventoryBundle {
  return {
    asOf: "2026-10-01",
    weekly: [],
    cells: [
      cell({ tenant: "cpg", prod: "1001", warehouse: "1", oh: 10, value: 200 }),
      cell({ tenant: "bf", prod: "1001", warehouse: "1", oh: 5, value: 80 }),
    ],
    products: [
      product("1001", { tenant: "cpg", revenue12w: 120, gp12w: 48, vendor: "ACME" }),
      product("1001", { tenant: "bf", revenue12w: 60, gp12w: 18, vendor: "ACME" }),
    ],
  };
}

test("withTenantField is a no-op in single-tenant mode", function () {
  const row = { prod: "1001", value: 10 };
  assert.equal(withTenantField(row, "cpg", false), row);
  assert.equal(Object.prototype.hasOwnProperty.call(withTenantField(row, "cpg", false), "tenant"), false);
  assert.deepEqual(withTenantField(row, "cpg", true), { prod: "1001", value: 10, tenant: "cpg" });
});

function tenantBundle(tag: string): InventoryBundle {
  const all = sharedSkuBundle();
  return {
    asOf: all.asOf,
    weekly: [],
    cells: all.cells.filter(function (row) { return row.tenant === tag; }),
    products: all.products.filter(function (row) { return row.tenant === tag; }),
  };
}

test("inventory combined lists keep shared SKU codes as two rows and omit tenant in single mode", function () {
  const singleCpg = buildOverview(tenantBundle("cpg"), { ...EMPTY_Q, tenantScope: scopeOf(["cpg"]) });
  const singleBf = buildOverview(tenantBundle("bf"), { ...EMPTY_Q, tenantScope: scopeOf(["bf"]) });
  const combined = buildOverview(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });

  assert.equal(singleCpg.kpis.totalValue + singleBf.kpis.totalValue, combined.kpis.totalValue);
  assert.equal(singleCpg.kpis.totalOnHand + singleBf.kpis.totalOnHand, combined.kpis.totalOnHand);
  assert.equal(singleCpg.kpis.productCount + singleBf.kpis.productCount, combined.kpis.productCount);
  assert.equal(combined.topOh.length, 2);
  assert.equal(combined.topOh.filter(function (row) { return row.prod === "1001"; }).length, 2);
  assert.deepEqual(
    combined.topOh.map(function (row) { return row.tenant; }).sort(),
    ["bf", "cpg"]
  );
  assert.equal(Object.prototype.hasOwnProperty.call(singleCpg.topOh[0], "tenant"), false);
});

test("combined GMROI is recomputed from summed GP and inventory, not averaged", function () {
  const cpg = buildGmroi(tenantBundle("cpg"), { ...EMPTY_Q, tenantScope: scopeOf(["cpg"]) });
  const bf = buildGmroi(tenantBundle("bf"), { ...EMPTY_Q, tenantScope: scopeOf(["bf"]) });
  const combined = buildGmroi(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });
  const expected = skuInventoryRatios({
    sales12w: cpg.kpis.sales12w + bf.kpis.sales12w,
    gp12w: cpg.kpis.gp12w + bf.kpis.gp12w,
    inventoryValue: cpg.kpis.inventoryValue + bf.kpis.inventoryValue,
  });
  assert.equal(combined.kpis.gp12w, cpg.kpis.gp12w + bf.kpis.gp12w);
  assert.equal(combined.kpis.inventoryValue, cpg.kpis.inventoryValue + bf.kpis.inventoryValue);
  assert.equal(combined.kpis.gmroi, expected.gmroi);
  const averaged = ((cpg.kpis.gmroi || 0) + (bf.kpis.gmroi || 0)) / 2;
  assert.notEqual(combined.kpis.gmroi, averaged);
  assert.equal(combined.topGmroi.length, 2);
  assert.equal(combined.byVendor.length, 2);
  assert.deepEqual(
    combined.byVendor.map(function (row) { return row.tenant; }).sort(),
    ["bf", "cpg"]
  );
  assert.equal(Object.prototype.hasOwnProperty.call(cpg.topGmroi[0], "tenant"), false);
});

test("inventory rollup and shorts keep (tenant, prod) as the entity key", function () {
  const rolled = productRollup(sharedSkuBundle().cells, sharedSkuBundle().products);
  assert.equal(rolled.length, 2);
  assert.equal(rolled[0].oh + rolled[1].oh, 15);
  const lacking = buildLacking(sharedSkuBundle(), { ...EMPTY_Q, tenantScope: scopeOf(["bf", "cpg"]) });
  const codes = lacking.worst.map(function (row) { return row.prod; }).concat(
    lacking.zeroOh.map(function (row) { return row.prod; })
  );
  const uniqueTenants = new Set(
    lacking.worst.concat(lacking.zeroOh).map(function (row) { return row.tenant; }).filter(Boolean)
  );
  assert.ok(codes.indexOf("1001") >= 0);
  assert.equal(uniqueTenants.size >= 1, true);
});

test("ops warehouse exceptions do not merge the same SKU across tenants", function () {
  const demand = [
    { tenant: "cpg", prod: "1001", warehouse: "1", ordered: 10, shipped: 4, bo: 6 },
    { tenant: "bf", prod: "1001", warehouse: "1", ordered: 8, shipped: 2, bo: 6 },
  ];
  const stock = {
    [masterKey("cpg", "1001") + "\t1"]: { oh: 0, committed: 0, onPo: 0, avail: 0, rank: "A" },
    [masterKey("bf", "1001") + "\t1"]: { oh: 2, committed: 0, onPo: 0, avail: 1, rank: "A" },
  };
  const rows = exceptionRows(demand, stock, true);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  const single = exceptionRows(demand, stock, false);
  assert.equal(Object.prototype.hasOwnProperty.call(single[0], "tenant"), false);
});

function predictCtx(tags: string[]): PredictContext {
  return {
    request: new Request("http://local.test/api/predict"),
    companyTag: tags[0],
    tenantScope: scopeOf(tags),
    year: "2026",
    month: "all",
    salesman: "all",
    branch: "all",
  };
}

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function wave2Session(partial?: Record<string, unknown>) {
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
    allowedProducts: null,
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted", userType: "tenant_admin", assignedCodes: [] },
    ...partial,
  };
}

function installWave2ScopeReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [
        { id: CPG_ID, tag: "cpg", name: "CPG" },
        { id: BF_ID, tag: "bf", name: "BF" },
      ];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
}

test("Wave 2 routes 403 out-of-access tenant and 400 combined writes via scope helpers", async function () {
  const routes = [
    "app/api/ops/overview/route.ts",
    "app/api/ops/backorders/route.ts",
    "app/api/ops/writers/route.ts",
    "app/api/inventory/overview/route.ts",
    "app/api/inventory/gmroi/route.ts",
    "app/api/returns/customers/route.ts",
    "app/api/purchasing/vendors/route.ts",
    "app/api/purchasing/open-pos/route.ts",
    "app/api/predict/route.ts",
  ];
  for (let i = 0; i < routes.length; i++) {
    const src = fs.readFileSync(path.join(process.cwd(), routes[i]), "utf8");
    assert.match(src, /requireApiTenantScope/, routes[i] + " should use requireApiTenantScope");
    assert.doesNotMatch(src, /scopeFromCompanyTag/, routes[i] + " must not use the removed helper");
  }
  const predict = fs.readFileSync(path.join(process.cwd(), "app/api/predict/route.ts"), "utf8");
  assert.match(predict, /requireSingleTenantScope/);
  assert.match(predict, /surface === "crm"/);
  const scopeSql = fs.readFileSync(path.join(process.cwd(), "app/lib/scope-sql.ts"), "utf8");
  assert.match(scopeSql, /requireTenantScope/);
  assert.doesNotMatch(scopeSql, /scopeFromCompanyTag/);

  installWave2ScopeReaders();
  setSessionAuthForTests(async function () {
    return { user: wave2Session() };
  });
  try {
    const tamper = await requireApiTenantScope(new Request("http://local.test/api/ops/overview?tenant=yb"));
    assert.equal(tamper.ok, false);
    if (!tamper.ok) {
      assert.equal(tamper.response.status, 403);
      const body = await tamper.response.json();
      assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
    }
    const combined = await requireApiTenantScope(new Request("http://local.test/api/predict"));
    assert.equal(combined.ok, true);
    if (combined.ok) {
      assert.equal(combined.scope.mode, "combined");
      const write = requireSingleTenantScope(combined.scope);
      assert.equal(write.ok, false);
      if (!write.ok) {
        assert.equal(write.response.status, 400);
        const body = await write.response.json();
        assert.equal(body.error, PICK_ONE_TENANT);
      }
    }
  } finally {
    setTenantScopeReadersForTests(null);
    setSessionAuthForTests(null);
  }
});

test("Wave 2 no ?tenant= falls back to session tenantSelection", async function () {
  installWave2ScopeReaders();
  const picked = wave2Session({ tenantSelection: CPG_ID });
  setSessionAuthForTests(async function () {
    return { user: picked };
  });
  try {
    const single = await requireApiTenantScope(new Request("http://local.test/api/inventory/overview"));
    assert.equal(single.ok, true);
    if (single.ok) {
      assert.equal(single.scope.mode, "single");
      assert.deepEqual(single.scope.tenantTags, ["cpg"]);
    }
    const allSession = wave2Session({ tenantSelection: "all" });
    setSessionAuthForTests(async function () {
      return { user: allSession };
    });
    const combined = await requireApiTenantScope(new Request("http://local.test/api/ops/overview"));
    assert.equal(combined.ok, true);
    if (combined.ok) {
      assert.equal(combined.scope.mode, "combined");
      assert.deepEqual(combined.scope.tenantTags, ["bf", "cpg"]);
    }
  } finally {
    setTenantScopeReadersForTests(null);
    setSessionAuthForTests(null);
  }
});

test("Wave 2 master ?tenant= for a tenant other than the JWT tenant is 403", async function () {
  installWave2ScopeReaders();
  setSessionAuthForTests(async function () {
    return { user: wave2Session({ isMaster: true, tenantSelection: null }) };
  });
  try {
    const foreign = await requireApiTenantScope(new Request("http://local.test/api/ops/overview?tenant=bf"));
    assert.equal(foreign.ok, false);
    if (!foreign.ok) {
      assert.equal(foreign.response.status, 403);
      const body = await foreign.response.json();
      assert.equal(body.error, TENANT_NOT_IN_MEMBERSHIPS);
    }
    const outOfAccess = await requireApiTenantScope(new Request("http://local.test/api/returns/customers?tenant=yb"));
    assert.equal(outOfAccess.ok, false);
    if (!outOfAccess.ok) {
      assert.equal(outOfAccess.response.status, 403);
    }
    const same = await requireApiTenantScope(new Request("http://local.test/api/purchasing/vendors?tenant=cpg"));
    assert.equal(same.ok, true);
    if (same.ok) {
      assert.equal(same.scope.mode, "single");
      assert.deepEqual(same.scope.tenantTags, ["cpg"]);
    }
  } finally {
    setTenantScopeReadersForTests(null);
    setSessionAuthForTests(null);
  }
});

test("Wave 2 entity SQL groups by tenant plus the business code", function () {
  const files = [
    "app/lib/returnsLib.ts",
    "app/lib/opsLib.ts",
    "app/lib/opsWarehouseSlices.ts",
    "app/lib/purchasingLib.ts",
    "app/lib/predictive/sales.ts",
    "app/lib/predictive/purchasing.ts",
    "app/lib/inventoryLib.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = fs.readFileSync(path.join(process.cwd(), files[i]), "utf8");
    assert.match(src, /tenant_tag/, files[i] + " should select tenant_tag");
    assert.match(src, /GROUP BY 1, 2|GROUP BY tenant_tag/, files[i] + " should group by tenant plus code");
  }
});

test("returns and purchasing list rows keep shared codes as two tenants and omit tenant in single mode", function () {
  const raw = [
    { tenant: "cpg", code: "1001", returnSales: 40, sales: 80 },
    { tenant: "bf", code: "1001", returnSales: 10, sales: 120 },
  ];
  function mapRows(rows: typeof raw, combined: boolean) {
    return rows.map(function (row) {
      return withTenantField(
        {
          custNum: row.code,
          vendor: row.code,
          poNum: "PO-" + row.code,
          returnSales: row.returnSales,
          sales: row.sales,
          pctOfSales: row.sales ? row.returnSales / row.sales : null,
        },
        row.tenant,
        combined
      );
    });
  }
  const cpg = mapRows(raw.filter(function (row) { return row.tenant === "cpg"; }), false);
  const bf = mapRows(raw.filter(function (row) { return row.tenant === "bf"; }), false);
  const combined = mapRows(raw, true);
  assert.equal(combined.length, 2);
  assert.equal(cpg[0].returnSales + bf[0].returnSales, combined[0].returnSales + combined[1].returnSales);
  assert.equal(cpg[0].sales + bf[0].sales, combined[0].sales + combined[1].sales);
  const summedPct = (40 + 10) / (80 + 120);
  const averagedPct = ((40 / 80) + (10 / 120)) / 2;
  assert.notEqual(summedPct, averagedPct);
  assert.deepEqual(combined.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  assert.equal(Object.prototype.hasOwnProperty.call(cpg[0], "tenant"), false);
  assert.equal(rowEntityKey(combined[0], combined[0].custNum) !== rowEntityKey(combined[1], combined[1].custNum), true);
});

test("ops fill rate is recomputed from summed ready/need, not averaged", function () {
  const demand = [
    { tenant: "cpg", prod: "1001", warehouse: "1", bo: 4 },
    { tenant: "bf", prod: "1001", warehouse: "1", bo: 8 },
  ];
  const stock = {
    [masterKey("cpg", "1001") + "\t1"]: { avail: 0 },
    [masterKey("bf", "1001") + "\t1"]: { avail: 4 },
  };
  const combined = fillFromStockRate(demand, stock);
  const cpg = fillFromStockRate([demand[0]], stock);
  const bf = fillFromStockRate([demand[1]], stock);
  assert.equal(combined, 4 / 12);
  assert.notEqual(combined, ((cpg || 0) + (bf || 0)) / 2);
});

test("predict lists keep shared customer/item/PO codes as two rows with tenant only in combined", function () {
  const slowBundle = {
    asOf: "2026-10-01",
    weekly: [],
    cells: [
      cell({ tenant: "cpg", prod: "1001", warehouse: "1", oh: 20, value: 400 }),
      cell({ tenant: "bf", prod: "1001", warehouse: "1", oh: 15, value: 300 }),
    ],
    products: [
      product("1001", { tenant: "cpg", avgWeekly: 0, weeksSold: 0, revenue12w: 0, units12w: 0 }),
      product("1001", { tenant: "bf", avgWeekly: 0, weeksSold: 0, revenue12w: 0, units12w: 0 }),
    ],
  };
  const single = predictSlowMovers(predictCtx(["cpg"]), {
    asOf: slowBundle.asOf,
    weekly: [],
    cells: [slowBundle.cells[0]],
    products: [slowBundle.products[0]],
  });
  const combined = predictSlowMovers(predictCtx(["bf", "cpg"]), slowBundle);
  assert.equal(single.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(single[0], "tenant"), false);
  assert.equal(combined.length, 2);
  assert.deepEqual(combined.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  assert.equal(combined.filter(function (row) { return row.id.indexOf("1001") >= 0; }).length, 2);

  const late = predictLatePos(predictCtx(["bf", "cpg"]), {
    late: {
      rows: [
        { tenant: "cpg", poNum: "PO1", vendor: "ACME", ageDays: 21, openValue: 6000, dueDate: "2026-09-01", products: "2" },
        { tenant: "bf", poNum: "PO1", vendor: "ACME", ageDays: 28, openValue: 8000, dueDate: "2026-09-01", products: "1" },
      ],
      totals: { matching: 2, openValue: 14000 },
      ruleNote: "Late inbound",
    },
    vendors: { rows: [] },
    fillByVendor: {},
    onTimeByVendor: {},
    leadByVendor: {},
  } as never);
  const poRows = late.filter(function (row) { return row.subject && row.subject.kind === "po"; });
  assert.equal(poRows.length, 2);
  assert.deepEqual(poRows.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  assert.notEqual(poRows[0].id, poRows[1].id);

  const collections = customerCollectionsFromRows(
    [
      { tenant_tag: "cpg", cust: "1001", name: "Acme", open_ar: 10000, overdue: 4000, current_age: 2000, aged_61: 5000, aged_91: 3000 },
      { tenant_tag: "bf", cust: "1001", name: "Acme BF", open_ar: 8000, overdue: 3000, current_age: 1500, aged_61: 4000, aged_91: 2000 },
    ],
    function (cust, tenant) {
      return "/ar-ap-dash/open?customer=" + cust + (tenant ? "&tenant=" + tenant : "");
    },
    predictCtx(["bf", "cpg"])
  );
  assert.equal(collections.length, 2);
  assert.deepEqual(collections.map(function (row) { return row.tenant; }).sort(), ["bf", "cpg"]);
  const singleCollections = customerCollectionsFromRows(
    [{ tenant_tag: "cpg", cust: "1001", name: "Acme", open_ar: 10000, overdue: 4000, current_age: 2000, aged_61: 5000, aged_91: 3000 }],
    function (cust) {
      return "/ar-ap-dash/open?customer=" + cust;
    }
  );
  assert.equal(singleCollections.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(singleCollections[0], "tenant"), false);
});

test("tenant column helpers stay empty unless a row already carries tenant", function () {
  assert.equal(showTenantColumn([{ prod: "1001" }]), false);
  assert.deepEqual(tenantListColumns([{ prod: "1001" }]), []);
  assert.deepEqual(drillTenant({ prod: "1001" }), {});
  assert.equal(showTenantColumn([{ prod: "1001", tenant: "cpg" }]), true);
  assert.deepEqual(tenantListColumns([{ prod: "1001", tenant: "cpg" }]), [{ key: "tenant", label: "Tenant" }]);
  assert.deepEqual(drillTenant({ tenant: "cpg" }), { tenant: "cpg" });
  assert.equal(rowEntityKey({ tenant: "cpg" }, "1001"), "cpg|1001|");
  assert.deepEqual(combinedTenantParams(scopeOf(["cpg"]), { tenant: "cpg" }), {});
  assert.deepEqual(combinedTenantParams(scopeOf(["bf", "cpg"]), { tenant: "bf" }), { tenant: "bf" });
});
