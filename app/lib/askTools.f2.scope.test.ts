/**
 * F2 combined-scope lock: loaders bind the session tags, never yb, and
 * empty scope throws. Captures neon tagged-template SQL.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { TenantAuthError } from "./auth/sessionTenant";
import { EMPTY_TENANT_SCOPE } from "./tenant-scope";
import { TENANT_SCOPE_MISMATCH, resolveScopedTenantTags } from "./tenantScopeQuery";

const sqlCalls: { text: string; values: unknown[] }[] = [];

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      sqlCalls.push({ text: strings, values: values });
      return Promise.resolve([]);
    }
    const parts = Array.from(strings);
    let text = parts[0] || "";
    for (let i = 0; i < values.length; i++) text += "$" + (i + 1) + (parts[i + 1] || "");
    sqlCalls.push({ text: text, values: values });
    return Promise.resolve([]);
  };
  sql.transaction = async function (queries: Promise<unknown>[]) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
    return out;
  };
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
    parseYearMonth: function () {
      return {
        year: 2026,
        month: 10,
        salesman: "",
        branch: "",
        startDate: "2026-01-01",
        endDate: "2026-10-23",
        productLine: "",
        priceGroup: "",
      };
    },
  },
});

const COMBINED = { tenantTags: ["bf", "cpg"] };
const request = new Request("http://360.local/ask");

let loadSalesman360: typeof import("./mikes360/salesman360").loadSalesman360;
let loadReturnsOverviewCore: typeof import("./returnsOverviewCore").loadReturnsOverviewCore;
let loadInventoryBundle: typeof import("./inventoryLib").loadInventoryBundle;
let loadOverviewCore: typeof import("./opsOverviewCore").loadOverviewCore;
let loadBackorders: typeof import("./opsLib").loadBackorders;
let listVendorsLite: typeof import("./mikes360/lists").listVendorsLite;
let listCustomersLite: typeof import("./mikes360/lists").listCustomersLite;
let loadPurchasingOverview: typeof import("./purchasingLib").loadPurchasingOverview;
let loadCustomerVariance: typeof import("./mikes360/loadCustomerVariance").loadCustomerVariance;
let loadWhyDownDrivers: typeof import("./bi/whyDownLoad").loadWhyDownDrivers;

before(async function () {
  ({ loadSalesman360 } = await import("./mikes360/salesman360"));
  ({ loadReturnsOverviewCore } = await import("./returnsOverviewCore"));
  ({ loadInventoryBundle } = await import("./inventoryLib"));
  ({ loadOverviewCore } = await import("./opsOverviewCore"));
  ({ loadBackorders } = await import("./opsLib"));
  ({ listVendorsLite } = await import("./mikes360/lists"));
  ({ listCustomersLite } = await import("./mikes360/lists"));
  ({ loadPurchasingOverview } = await import("./purchasingLib"));
  ({ loadCustomerVariance } = await import("./mikes360/loadCustomerVariance"));
  ({ loadWhyDownDrivers } = await import("./bi/whyDownLoad"));
});

afterEach(function () {
  sqlCalls.length = 0;
});

function assertScopedTo(tags: string[]) {
  assert.ok(sqlCalls.length, "expected SQL");
  for (let i = 0; i < sqlCalls.length; i++) {
    const call = sqlCalls[i];
    assert.equal(/IS NULL OR[\s\S]{0,80}tenant_id/.test(call.text), false, call.text.slice(0, 180));
    const bound = call.values.filter(function (value) {
      return Array.isArray(value) && value.join(",") === tags.join(",");
    });
    const hasAny = /=\s*ANY\(/.test(call.text);
    if (/tenant_id/.test(call.text)) {
      assert.ok(hasAny, "tenant_id without ANY: " + call.text.slice(0, 180));
      assert.ok(bound.length || call.values.indexOf(tags) >= 0 || call.values.some(function (v) {
        return Array.isArray(v) && v[0] === tags[0];
      }), "did not bind " + tags.join(",") + " in " + JSON.stringify(call.values));
      assert.equal(call.values.some(function (v) {
        return v === "yb" || (Array.isArray(v) && v.indexOf("yb") >= 0);
      }), false);
    }
  }
}

test("combined salesman 360 SQL binds membership tags, not yb", async function () {
  await loadSalesman360({
    request: request,
    companyTag: null,
    tenantScope: COMBINED,
    year: "2026",
    month: "10",
    salesman: "18",
    branch: "",
    skipNarrative: true,
    mode: "slices",
  });
  const ytd = sqlCalls.filter(function (c) {
    return /nte_invoice_h/.test(c.text) && /cust_num/.test(c.text);
  });
  assert.ok(ytd.length, "expected salesman YTD SQL");
  assertScopedTo(["bf", "cpg"]);
});

test("combined returns overview SQL binds membership tags", async function () {
  try {
    await loadReturnsOverviewCore({
      companyTag: null,
      tenantScope: COMBINED,
      tenantTags: ["bf", "cpg"],
      year: 2026,
      month: 10,
      startDate: "2026-01-01",
      endDate: "2026-10-23",
      kpiStart: "2026-01-01",
      kpiEnd: "2026-10-23",
      prevStart: "2025-01-01",
      prevEnd: "2025-10-23",
      salesman: "",
      branch: "",
      productLine: "",
      priceGroup: "",
      customer: "",
    });
  } catch {
    /* presentReturnsOverviewForSession needs a Next request; SQL already ran */
  }
  assertScopedTo(["bf", "cpg"]);
});

test("combined inventory bundle SQL binds membership tags", async function () {
  await loadInventoryBundle(null, { tenantScope: COMBINED });
  assertScopedTo(["bf", "cpg"]);
});

test("combined ops overview SQL binds membership tags", async function () {
  await loadOverviewCore({
    companyTag: null,
    tenantScope: COMBINED,
    tenantTags: ["bf", "cpg"],
    salesman: "",
    branch: "",
    productLine: "",
    priceGroup: "",
    warehouse: "",
    writer: "",
    kpiStart: "2026-01-01",
    kpiEnd: "2026-10-23",
    kpiLabel: "YTD",
    vsLabel: "LYTD",
  } as any);
  assertScopedTo(["bf", "cpg"]);
});

test("combined ops backorders SQL binds membership tags", async function () {
  await loadBackorders({
    companyTag: null,
    tenantScope: COMBINED,
    tenantTags: ["bf", "cpg"],
    salesman: "",
    branch: "",
    productLine: "",
    priceGroup: "",
    warehouse: "",
    writer: "",
    year: 2026,
    month: 10,
    kpiStart: "2026-01-01",
    kpiEnd: "2026-10-23",
    kpiLabel: "YTD",
    vsLabel: "LYTD",
  } as any);
  assertScopedTo(["bf", "cpg"]);
});

test("combined vendor/customer lists bind membership tags", async function () {
  await listVendorsLite(request, null, null, COMBINED);
  await listCustomersLite(request, null, null, COMBINED);
  assertScopedTo(["bf", "cpg"]);
});

test("combined purchasing overview SQL binds membership tags", async function () {
  await loadPurchasingOverview({
    companyTag: null,
    tenantScope: COMBINED,
    tenantTags: ["bf", "cpg"],
    year: 2026,
    month: 10,
    branch: null,
    vendor: null,
    buyer: null,
    warehouse: null,
  });
  assert.ok(sqlCalls.length, "expected purchasing SQL");
  for (let i = 0; i < sqlCalls.length; i++) {
    const call = sqlCalls[i];
    if (!/tenant_id/.test(call.text) && !call.values.some(function (v) { return Array.isArray(v); })) continue;
    assert.equal(call.values.some(function (v) {
      return v === "yb" || (Array.isArray(v) && v.indexOf("yb") >= 0);
    }), false);
    assert.ok(
      /ANY\(/.test(call.text) || call.values.some(function (v) {
        return Array.isArray(v) && v.join(",") === "bf,cpg";
      }),
      call.text.slice(0, 200)
    );
  }
});

test("empty combined scope denies before SQL", async function () {
  assert.throws(
    function () {
      resolveScopedTenantTags({ companyTag: null, tenantScope: { tenantTags: [] } });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && (e as TenantAuthError).message === EMPTY_TENANT_SCOPE;
    }
  );
  await assert.rejects(function () {
    return loadInventoryBundle(null, { tenantScope: { tenantTags: [] } });
  });
  await assert.rejects(function () {
    return listVendorsLite(request, null, null, { tenantTags: [] });
  });
  assert.equal(sqlCalls.length, 0);
});

test("combined customer variance SQL binds membership tags, not yb", async function () {
  await loadCustomerVariance({
    request: request,
    companyTag: null,
    tenantScope: COMBINED,
    customer: "0000189",
  });
  assertScopedTo(["bf", "cpg"]);
});

test("combined why-down SQL binds membership tags, not yb", async function () {
  await loadWhyDownDrivers({
    companyTag: null,
    tenantScope: COMBINED,
    year: 2026,
    month: 10,
    salesman: "18",
  });
  assertScopedTo(["bf", "cpg"]);
});

test("out-of-scope selected tag binds the mismatch sentinel", function () {
  assert.deepEqual(
    resolveScopedTenantTags({ companyTag: "yb", tenantScope: COMBINED }),
    [TENANT_SCOPE_MISMATCH]
  );
});
