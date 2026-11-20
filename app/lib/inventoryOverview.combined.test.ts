/**
 * Combined-scope inventory overview: All must equal the sum of per-tenant
 * totals. Shared SKUs used to collapse on prod+warehouse (last write wins).
 */
import assert from "node:assert/strict";
import { afterEach, before, describe, mock, test } from "node:test";
import { TenantAuthError } from "./auth/tenantAuthError";
import { EMPTY_TENANT_SCOPE } from "./tenantScopeConstants";
import { TENANT_SCOPE_MISMATCH, resolveScopedTenantTags } from "./tenantScopeQuery";

type StockRow = {
  tenant: string;
  prod: string;
  warehouse: string;
  oh: number;
  stock_value: number;
  unit_cost: number;
  loaded_at: string;
};

const STOCK: StockRow[] = [
  { tenant: "bf", prod: "SKU-SHARE", warehouse: "1", oh: 10, stock_value: 2000000, unit_cost: 200000, loaded_at: "2026-10-18T06:00:00.000Z" },
  { tenant: "bf", prod: "SKU-BF", warehouse: "1", oh: 4, stock_value: 890000, unit_cost: 222500, loaded_at: "2026-10-18T06:00:00.000Z" },
  { tenant: "cpg", prod: "SKU-SHARE", warehouse: "1", oh: 3, stock_value: 240000, unit_cost: 80000, loaded_at: "2026-10-17T06:00:00.000Z" },
];

type WeeklyRow = {
  tenant: string;
  prod: string;
  week: string;
  units: number;
  sales: number;
  gp: number;
  product_line?: string;
  price_group?: string;
  vendor?: string;
};

/** Demand-only SKUs (no stock row). Unique tags so the 30s bundle cache does not collide with bf/cpg. */
const WEEKLY: WeeklyRow[] = [
  { tenant: "fold-bf", prod: "ABC-1", week: "2026-10-12", units: 4, sales: 40, gp: 8, product_line: "Line", vendor: "Acme" },
  { tenant: "fold-bf", prod: "abc-1", week: "2026-10-05", units: 2, sales: 20, gp: 4, product_line: "Line", vendor: "Acme" },
  { tenant: "fold-cpg", prod: "ABC-1", week: "2026-10-12", units: 3, sales: 30, gp: 6, product_line: "Line", vendor: "Acme" },
];

const sqlCalls: { text: string; values: unknown[] }[] = [];

function boundTags(values: unknown[]): string[] {
  for (let i = 0; i < values.length; i++) {
    if (Array.isArray(values[i])) return (values[i] as unknown[]).map(function (v) {
      return String(v);
    });
  }
  return [];
}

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
    const tags = boundTags(values);
    if (/nte_inventory_value/.test(text)) {
      return Promise.resolve(
        STOCK.filter(function (row) {
          return tags.indexOf(row.tenant) >= 0;
        })
      );
    }
    if (/nte_invoice_d/.test(text)) {
      return Promise.resolve(
        WEEKLY.filter(function (row) {
          return tags.indexOf(row.tenant) >= 0;
        })
      );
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

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

const EMPTY_Q = {
  products: [] as string[],
  ranks: [] as string[],
  warehouses: [] as string[],
  lines: [] as string[],
  priceGroups: [] as string[],
  vendors: [] as string[],
  demand: null,
  valueAnalysis: null,
};

const SCOPE = { tenantTags: ["bf", "cpg"] };
const FOLD_SCOPE = { tenantTags: ["fold-bf", "fold-cpg"] };

let loadInventoryBundle: typeof import("./inventoryLib").loadInventoryBundle;
let buildOverview: typeof import("./inventoryLib").buildOverview;
let buildLacking: typeof import("./inventoryLib").buildLacking;
let lackingExportRows: typeof import("./inventoryLib").lackingExportRows;
let catalogsFrom: typeof import("./inventoryLib").catalogsFrom;
let filterCells: typeof import("./inventoryLib").filterCells;

before(async function () {
  ({ loadInventoryBundle, buildOverview, buildLacking, lackingExportRows, catalogsFrom, filterCells } = await import("./inventoryLib"));
});

afterEach(function () {
  sqlCalls.length = 0;
});

function totals(companyTag: string | null) {
  return loadInventoryBundle(companyTag, { companyTag: companyTag, tenantScope: SCOPE }).then(function (bundle) {
    return buildOverview(bundle, EMPTY_Q, { now: new Date("2026-10-18T16:00:00.000Z") });
  });
}

function assertReadOnlySql() {
  for (let i = 0; i < sqlCalls.length; i++) {
    const text = sqlCalls[i].text.toUpperCase();
    assert.equal(/\bALTER\b/.test(text), false, sqlCalls[i].text.slice(0, 120));
    assert.equal(/\bINSERT\b/.test(text), false, sqlCalls[i].text.slice(0, 120));
    assert.equal(/\bUPDATE\b/.test(text), false, sqlCalls[i].text.slice(0, 120));
    assert.equal(/\bDELETE\b/.test(text), false, sqlCalls[i].text.slice(0, 120));
  }
}

describe("inventory overview combined scope", { concurrency: false }, function () {
  test("combined inventory overview All equals the sum of per-tenant totals", async function () {
    const all = await totals(null);
    const bf = await totals("bf");
    const cpg = await totals("cpg");
    assert.equal(bf.kpis.totalValue, 2890000);
    assert.equal(cpg.kpis.totalValue, 240000);
    assert.equal(all.kpis.totalValue, bf.kpis.totalValue + cpg.kpis.totalValue);
    assert.equal(all.kpis.totalOnHand, bf.kpis.totalOnHand + cpg.kpis.totalOnHand);
    assert.equal(all.kpis.totalValue, 3130000);
    assert.notEqual(all.kpis.totalValue, 2890000);
    assert.equal(bf.kpis.productCount, 2);
    assert.equal(cpg.kpis.productCount, 1);
    assert.equal(all.kpis.productCount, bf.kpis.productCount + cpg.kpis.productCount);
    assert.equal(all.kpis.productCount, 3);
    assertReadOnlySql();
  });

  test("out-of-scope inventory tag binds the mismatch sentinel and returns 0 rows", async function () {
    const tags = resolveScopedTenantTags({ companyTag: "yb", tenantScope: SCOPE });
    assert.deepEqual(tags, [TENANT_SCOPE_MISMATCH]);
    const bundle = await loadInventoryBundle("yb", { companyTag: "yb", tenantScope: SCOPE });
    const overview = buildOverview(bundle, EMPTY_Q, { now: new Date("2026-10-18T16:00:00.000Z") });
    assert.equal(overview.kpis.totalValue, 0);
    assert.equal(overview.kpis.totalOnHand, 0);
    assert.ok(sqlCalls.some(function (call) {
      return call.values.some(function (value) {
        return Array.isArray(value) && value[0] === TENANT_SCOPE_MISMATCH;
      });
    }));
    assertReadOnlySql();
  });

  test("empty combined inventory scope returns 403 before SQL", async function () {
    await assert.rejects(
      function () {
        return loadInventoryBundle(null, { tenantScope: { tenantTags: [] } });
      },
      function (e: unknown) {
        return e instanceof TenantAuthError && (e as TenantAuthError).status === 403 && (e as TenantAuthError).message === EMPTY_TENANT_SCOPE;
      }
    );
    assert.equal(sqlCalls.length, 0);
  });

  test("demand-only SKU keeps stored case in shorts, CSV, Ask rows, and SKU filter", async function () {
    const all = await loadInventoryBundle(null, { companyTag: null, tenantScope: FOLD_SCOPE });
    const bf = await loadInventoryBundle("fold-bf", { companyTag: "fold-bf", tenantScope: FOLD_SCOPE });
    const cpg = await loadInventoryBundle("fold-cpg", { companyTag: "fold-cpg", tenantScope: FOLD_SCOPE });

    assert.deepEqual(
      all.products.map(function (row) {
        return row.tenant + ":" + row.prod;
      }).sort(),
      ["fold-bf:ABC-1", "fold-cpg:ABC-1"]
    );
    assert.equal(bf.products.length, 1);
    assert.equal(bf.products[0].prod, "ABC-1");
    assert.equal(bf.products[0].tenant, "fold-bf");
    assert.equal(bf.products[0].units12w, 6);
    assert.equal(cpg.products[0].prod, "ABC-1");
    assert.equal(cpg.products[0].tenant, "fold-cpg");
    assert.equal(cpg.products[0].units12w, 3);
    assert.equal(all.products.length, bf.products.length + cpg.products.length);

    const catalogs = catalogsFrom(all);
    assert.ok(catalogs.products.indexOf("ABC-1") >= 0);
    assert.equal(catalogs.products.indexOf("abc-1"), -1);
    const overview = buildOverview(all, EMPTY_Q, { now: new Date("2026-10-18T16:00:00.000Z") });
    assert.ok(overview.catalogs.products.indexOf("ABC-1") >= 0);
    assert.equal(overview.catalogs.products.indexOf("abc-1"), -1);

    const hit = filterCells(all, Object.assign({}, EMPTY_Q, { products: ["ABC-1"] }), { demandOnly: true });
    assert.equal(hit.products.length, 2);
    assert.ok(
      hit.products.every(function (row) {
        return row.prod === "ABC-1";
      })
    );
    const miss = filterCells(all, Object.assign({}, EMPTY_Q, { products: ["abc-1"] }), { demandOnly: true });
    assert.equal(miss.products.length, 0);

    const lacking = buildLacking(all, EMPTY_Q);
    const csv = lackingExportRows(all, EMPTY_Q);
    function askPick(row: { tenant?: string; prod?: string; oh?: number; shortQty?: number }) {
      return { tenant: row.tenant, prod: row.prod, oh: row.oh, shortQty: row.shortQty };
    }
    const worst = lacking.worst.map(askPick);
    const zeroOh = lacking.zeroOh.map(askPick);
    const incoming = lacking.incoming.map(askPick);
    function assertOriginalCase(rows: Array<{ prod?: string }>) {
      assert.ok(rows.length > 0);
      for (let i = 0; i < rows.length; i++) {
        assert.equal(rows[i].prod, "ABC-1");
        assert.notEqual(rows[i].prod, "abc-1");
      }
    }
    assertOriginalCase(lacking.worst);
    assertOriginalCase(lacking.zeroOh);
    assertOriginalCase(lacking.incoming);
    assertOriginalCase(csv);
    assertOriginalCase(worst);
    assertOriginalCase(zeroOh);
    assertOriginalCase(incoming);
    assert.equal(lacking.kpis.zeroOhWithDemand, 2);
    assertReadOnlySql();
  });
});
