/**
 * Ask get_product_360 must pass the gated TenantScope through to Product 360.
 * Combined (companyTag=null) used to read every warehouse tenant.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { buildTenantScope } from "./tenant-scope";
import { PICK_ONE_TENANT } from "./tenantScopeConstants";
import { resolveProduct360TenantQuery } from "./mikes360/product360Scope";
import type { AskContext } from "./askTools";

const loads: Record<string, unknown>[] = [];
const YB_ONLY = "YBONLY";
const BF_SKU = "BFGOOD";
const YB_SALES = 99999;

const BF = { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", tag: "bf", name: "BF" };
const CPG = { id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", tag: "cpg", name: "CPG" };
const YB = { id: "11111111-1111-1111-1111-111111111111", tag: "yb", name: "Y&B" };

mock.module(new URL("./demo/session.ts", import.meta.url).href, {
  namedExports: {
    sessionDemoEnabled: async function () {
      return false;
    },
  },
});

mock.module(new URL("./mikes360/product360.ts", import.meta.url).href, {
  namedExports: {
    loadProduct360: async function (opts: {
      companyTag?: string | null;
      tenantScope?: { tenantTags?: string[] | null } | null;
      product?: string | null;
    }) {
      loads.push(opts as Record<string, unknown>);
      const q = resolveProduct360TenantQuery(opts);
      const yb = q.tenantTags.indexOf("yb") >= 0;
      const bf = q.tenantTags.indexOf("bf") >= 0;
      const sku = String(q.product || "").toLowerCase();
      let ytd = 0;
      let name = sku;
      if (yb && (sku === YB_ONLY.toLowerCase() || sku === "bx122")) {
        ytd = YB_SALES;
        name = "YB secret";
      } else if (bf && sku === BF_SKU.toLowerCase()) {
        ytd = 120;
        name = "BF widget";
      }
      return {
        identity: { product: q.product, name: name },
        sales: { ytd: ytd, lytd: 0, growthPct: null, gp: 0, gpPct: null, units: 0, invoices: 0, customers: 0, vsLabel: "LYTD" },
        inventory: q.companyTag ? { data: { kpis: {} } } : { error: PICK_ONE_TENANT },
        orders: { data: { kpis: {} } },
        returns: q.companyTag ? { data: { kpis: {} } } : { error: PICK_ONE_TENANT },
        mikeBrief: null,
        sources: [],
      };
    },
  },
});

let runAskTool: typeof import("./askTools").runAskTool;

before(async function () {
  ({ runAskTool } = await import("./askTools"));
});

afterEach(function () {
  loads.length = 0;
});

function combinedCtx(product?: string): AskContext {
  return {
    request: new Request("http://local.test/api/ask"),
    companyTag: null,
    tenantScope: buildTenantScope({ tenants: [BF, CPG], mode: "combined" }),
    year: "2026",
    month: "all",
    salesman: "all",
    branch: "all",
    product: product || "",
  };
}

function ybCtx(product?: string): AskContext {
  return {
    request: new Request("http://local.test/api/ask"),
    companyTag: "yb",
    tenantScope: buildTenantScope({ tenants: [YB], mode: "single" }),
    year: "2026",
    month: "all",
    salesman: "all",
    branch: "all",
    product: product || "",
  };
}

function salesYtd(result: { data?: { sales?: { ytd?: number } } }) {
  return result && result.data && result.data.sales ? Number(result.data.sales.ytd || 0) : 0;
}

test("Ask Combined bf+cpg asking about a yb-only SKU gets no yb data", async function () {
  const result = await runAskTool("get_product_360", combinedCtx(), { product: YB_ONLY });
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(salesYtd(result), 0);
  assert.equal(loads.length, 1);
  assert.equal(loads[0].companyTag, null);
  const scope = loads[0].tenantScope as { tenantTags: string[] };
  assert.ok(scope && scope.tenantTags.indexOf("bf") >= 0 && scope.tenantTags.indexOf("cpg") >= 0);
  assert.equal(scope.tenantTags.indexOf("yb"), -1);
});

test("Ask Combined out-of-scope tag yb:SKU is 0 rows or Pick one tenant", async function () {
  const result = await runAskTool("get_product_360", combinedCtx(), { product: "yb:" + YB_ONLY });
  const ytd = salesYtd(result);
  const err = String(result.error || "");
  assert.ok(result.ok === true || err.indexOf(PICK_ONE_TENANT) >= 0, err || "expected 0 rows or Pick one tenant");
  if (result.ok) assert.equal(ytd, 0);
  assert.notEqual(ytd, YB_SALES);
});

test("Ask Combined in-scope SKU still works", async function () {
  const result = await runAskTool("get_product_360", combinedCtx(), { product: BF_SKU });
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(salesYtd(result), 120);
});

test("Ask single-tenant Product 360 is unchanged", async function () {
  const result = await runAskTool("get_product_360", ybCtx(), { product: "BX122" });
  assert.equal(result.ok, true, String(result.error || ""));
  assert.equal(salesYtd(result), YB_SALES);
  assert.equal(loads[0].companyTag, "yb");
});
