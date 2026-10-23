/**
 * Product 360 tenant lock. Combined Ask used to query every warehouse tenant
 * when companyTag was null. These tests bind a fake neon client and assert
 * the session tags are the only ones that can return rows.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { parseYearMonth } from "../parseYearMonth";
import { buildTenantScope } from "../tenant-scope";
import { PICK_ONE_TENANT } from "../tenantScopeConstants";
import { rememberProductLineCandidates, resetProductLineAliasMapForTests } from "../demo/productLineAlias";
import { overlaySkuAlias } from "../demo/skuAlias";
import { PRODUCT_360_TENANT_MISMATCH } from "./product360Scope";

const sqlCalls: { strings: string[]; values: unknown[] }[] = [];
const inventoryTags: Array<string | null | undefined> = [];
let demoSessionOn = false;

const YB_ONLY = "YBONLY";
const BF_SKU = "BFGOOD";
const YB_SALES = 99999;

const BF = { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", tag: "bf", name: "BF" };
const CPG = { id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", tag: "cpg", name: "CPG" };
const YB = { id: "11111111-1111-1111-1111-111111111111", tag: "yb", name: "Y&B" };

function zeroTotals() {
  return {
    description: "",
    product_line: "Unknown",
    price_group: "Unknown",
    vendor: "Unknown",
    ytd: 0,
    lytd: 0,
    gp: 0,
    gp_ly: 0,
    units: 0,
    invoices: 0,
    customers: 0,
  };
}

function boundTags(strings: string[], values: unknown[]): string[] {
  for (let i = 0; i < values.length; i++) {
    const after = strings[i + 1] || "";
    if (Array.isArray(values[i]) && /::text\[\]/.test(after)) {
      return (values[i] as unknown[]).map(function (tag) {
        return String(tag);
      });
    }
  }
  return [];
}

function boundProduct(strings: string[], values: unknown[]): string {
  for (let i = 0; i < values.length; i++) {
    const before = strings[i] || "";
    if (/LOWER\($/.test(before)) return String(values[i] == null ? "" : values[i]);
  }
  return "";
}

function tagsAllow(tags: string[], tag: string) {
  const wanted = tag.toLowerCase();
  for (let i = 0; i < tags.length; i++) {
    if (String(tags[i]).toLowerCase() === wanted) return true;
  }
  return false;
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    const text = parts.join("");
    const product = boundProduct(parts, values);
    const tags = boundTags(parts, values);
    const unscoped = /IS NULL OR\s+TRIM\([hd]\.tenant_id/i.test(text);
    const allowYb = unscoped || tagsAllow(tags, "yb");
    const allowBf = unscoped || tagsAllow(tags, "bf");
    if (/as ytd\b/i.test(text) || /\bytd,/.test(text)) {
      if (allowYb && (product.toLowerCase() === YB_ONLY.toLowerCase() || product.toLowerCase() === "bx122")) {
        return Promise.resolve([Object.assign(zeroTotals(), { description: "YB secret", ytd: YB_SALES, gp: 1000 })]);
      }
      if (allowBf && product.toLowerCase() === BF_SKU.toLowerCase()) {
        return Promise.resolve([Object.assign(zeroTotals(), { description: "BF widget", ytd: 120, gp: 20 })]);
      }
      return Promise.resolve([zeroTotals()]);
    }
    return Promise.resolve([]);
  };
  sql.transaction = async function (queries: Promise<unknown>[]) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
    return out;
  };
  return sql;
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

mock.module(new URL("../demo/session.ts", import.meta.url).href, {
  namedExports: {
    sessionDemoEnabled: async function () {
      return demoSessionOn;
    },
  },
});

mock.module(new URL("../loadInvoiceDrilldown.ts", import.meta.url).href, {
  namedExports: {
    loadInvoiceDrilldown: async function () {
      return { rows: [], totals: { rows: 0, revenue: 0, gp: 0 } };
    },
  },
});

mock.module(new URL("../inventoryLib.ts", import.meta.url).href, {
  namedExports: {
    loadInventoryBundle: async function (tag?: string | null) {
      inventoryTags.push(tag);
      return { cells: [], asOf: null };
    },
    buildOverview: function () {
      return { kpis: {}, valueByWarehouse: [] };
    },
    buildGmroi: function () {
      return { kpis: {}, topGmroi: [] };
    },
    buildLacking: function () {
      return { kpis: {}, worst: [] };
    },
  },
});

mock.module(new URL("../returnsLib.ts", import.meta.url).href, {
  namedExports: {
    loadReturnsOverview: async function () {
      return { kpis: {} };
    },
  },
});

let loadProduct360: typeof import("./product360").loadProduct360;

before(async function () {
  ({ loadProduct360 } = await import("./product360"));
});

afterEach(function () {
  sqlCalls.length = 0;
  inventoryTags.length = 0;
  demoSessionOn = false;
  resetProductLineAliasMapForTests();
});

function req() {
  return new Request("http://local.test/api/mikes-360/product?year=2026");
}

function combinedScope() {
  return buildTenantScope({ tenants: [BF, CPG], mode: "combined" });
}

function ybScope() {
  return buildTenantScope({ tenants: [YB], mode: "single" });
}

function baseOpts(extra: Record<string, unknown>) {
  return Object.assign(
    {
      request: req(),
      year: "2026",
      month: "all",
      salesman: "all",
      branch: "all",
      skipNarrative: true,
      mode: "core" as const,
    },
    extra
  );
}

function assertNoUnscopedTenantSql() {
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].strings.join("");
    if (/tenant_id/i.test(text)) {
      assert.equal(/IS NULL OR\s+TRIM\([hd]\.tenant_id/i.test(text), false, text);
      assert.match(text, /= ANY\(/);
    }
  }
}

test("Product 360 source never uses null-companyTag to mean all tenants", function () {
  const src = readFileSync("app/lib/mikes360/product360.ts", "utf8");
  assert.doesNotMatch(src, /\$\{companyTag\}::text IS NULL OR/);
  assert.match(src, /TRIM\([hd]\.tenant_id::text\) = ANY\(\$\{tenantTags\}::text\[\]\)/);
  assert.match(src, /tenantScope: tenantScope/);
  const tools = readFileSync("app/lib/askTools.ts", "utf8");
  assert.match(tools, /name: "get_product_360"[\s\S]*?tenantScope: scoped\.tenantScope/);
  const route = readFileSync("app/api/mikes-360/product/route.ts", "utf8");
  assert.match(route, /requireApiTenantTab/);
  assert.match(route, /loadProduct360/);
});

test("scoped Combined user asking about a yb-only SKU gets no yb data", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: null,
      tenantScope: combinedScope(),
      product: YB_ONLY,
    })
  );
  assert.notEqual(data.sales && data.sales.ytd, YB_SALES);
  assert.equal(data.sales && data.sales.ytd, 0);
  assert.notEqual(data.identity && data.identity.name, "YB secret");
  let sawTags = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const tags = boundTags(sqlCalls[i].strings, sqlCalls[i].values);
    if (!tags.length) continue;
    sawTags = true;
    assert.equal(tags.indexOf("yb"), -1);
    assert.ok(tags.indexOf("bf") >= 0 && tags.indexOf("cpg") >= 0);
  }
  assert.equal(sawTags, true);
  assertNoUnscopedTenantSql();
});

test("out-of-scope tag yb:SKU on Combined is 0 rows, never yb", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: null,
      tenantScope: combinedScope(),
      product: "yb:" + YB_ONLY,
    })
  );
  assert.equal(data.sales && data.sales.ytd, 0);
  let sawMismatch = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const tags = boundTags(sqlCalls[i].strings, sqlCalls[i].values);
    if (!tags.length) continue;
    assert.deepEqual(tags, [PRODUCT_360_TENANT_MISMATCH]);
    sawMismatch = true;
  }
  assert.equal(sawMismatch, true);
  assertNoUnscopedTenantSql();
});

test("in-scope SKU still works on Combined", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: null,
      tenantScope: combinedScope(),
      product: BF_SKU,
    })
  );
  assert.equal(data.sales && data.sales.ytd, 120);
  assert.equal(data.identity && data.identity.name, "BF widget");
  assertNoUnscopedTenantSql();
});

test("single-tenant Product 360 is unchanged", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: "yb",
      tenantScope: ybScope(),
      product: "BX122",
    })
  );
  assert.equal(data.sales && data.sales.ytd, YB_SALES);
  assert.equal(data.identity && data.identity.name, "YB secret");
  for (let i = 0; i < sqlCalls.length; i++) {
    const tags = boundTags(sqlCalls[i].strings, sqlCalls[i].values);
    if (!tags.length) continue;
    assert.deepEqual(tags, ["yb"]);
  }
});

test("Masters keep selected-tenant behaviour and do not widen", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: "yb",
      tenantScope: buildTenantScope({ tenants: [BF, CPG, YB], mode: "single" }),
      product: YB_ONLY,
    })
  );
  assert.equal(data.sales && data.sales.ytd, YB_SALES);
  for (let i = 0; i < sqlCalls.length; i++) {
    const tags = boundTags(sqlCalls[i].strings, sqlCalls[i].values);
    if (!tags.length) continue;
    assert.deepEqual(tags, ["yb"]);
    assert.equal(tags.indexOf("bf"), -1);
  }
});

test("Combined inventory/returns require one tenant instead of loading every warehouse", async function () {
  const data = await loadProduct360(
    baseOpts({
      companyTag: null,
      tenantScope: combinedScope(),
      product: BF_SKU,
      mode: "slices",
    })
  );
  assert.equal(data.inventory && data.inventory.error, PICK_ONE_TENANT);
  assert.equal(data.returns && data.returns.error, PICK_ONE_TENANT);
  assert.deepEqual(inventoryTags, []);
});

test("N2: mismatch tag:SKU is 0 rows; non-Demo with a warm alias cache does not decode", async function () {
  rememberProductLineCandidates("bf", ["BX"]);
  const alias = overlaySkuAlias("BX-122", ["BX"], "bf");
  assert.notEqual(alias, "BX-122");
  assert.equal(alias.indexOf("BX-122"), -1);

  const mismatch = await loadProduct360(
    baseOpts({
      companyTag: "bf",
      tenantScope: combinedScope(),
      product: "yb:" + YB_ONLY,
    })
  );
  assert.equal(mismatch.sales && mismatch.sales.ytd, 0);

  sqlCalls.length = 0;
  const data = await loadProduct360(
    baseOpts({
      companyTag: "bf",
      tenantScope: combinedScope(),
      product: alias,
    })
  );
  assert.equal(data.selectedProduct, alias);
  let sawProduct = false;
  for (let i = 0; i < sqlCalls.length; i++) {
    const product = boundProduct(sqlCalls[i].strings, sqlCalls[i].values);
    if (!product) continue;
    sawProduct = true;
    assert.equal(product, alias);
    assert.equal(product.indexOf("BX-122"), -1);
  }
  assert.equal(sawProduct, true);
});
