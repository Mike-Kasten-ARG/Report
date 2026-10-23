/**
 * Invoice drill must strip tag:SKU the same way margin / orders do.
 * product=yb:BX122 used to match PROD literally and return 0 rows.
 */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import { buildTenantScope } from "./tenant-scope";

const sessionBox: { current: { user: Record<string, unknown> } | null } = { current: null };

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

const BX122_LINE = {
  tenant_tag: "yb",
  invoice_num: "INV-122",
  inv_date: "2026-03-15",
  prod: "BX122",
  prod_desc: "Box 122",
  qty: "10",
  line_ext: "250.00",
  vendor: "Acme",
  salesman: "CT",
  state: "CT",
};

function createSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const text = typeof strings === "string" ? strings : Array.from(strings).join("");
    if (values.indexOf("yb:BX122") >= 0) {
      return Promise.resolve(/COUNT\(\*\)/i.test(text) ? [{ row_count: 0, revenue: 0 }] : []);
    }
    if (values.indexOf("BX122") >= 0 && /nte_invoice_d/i.test(text)) {
      if (/COUNT\(\*\)/i.test(text)) return Promise.resolve([{ row_count: 1, revenue: 250 }]);
      return Promise.resolve([BX122_LINE]);
    }
    return Promise.resolve([]);
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

const YB = { id: "11111111-1111-1111-1111-111111111111", tag: "yb", name: "Y&B" };

function req(query: string) {
  return new Request("http://local.test/api/drilldown?" + query);
}

test("invoice drill yb:BX122 and BX122 return the same rows", async function () {
  sessionBox.current = {
    user: {
      userId: "user-yb",
      username: "pat",
      isMaster: false,
      forceDemo: false,
      tenantId: YB.id,
      tenantCompanyTag: "yb",
      tenantName: "Y&B",
      allowedTenantIds: [YB.id],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
  const { loadInvoiceDrilldown } = await import("./loadInvoiceDrilldown.ts");
  const scope = buildTenantScope({ tenants: [YB], mode: "single" });
  const tagged = await loadInvoiceDrilldown(
    req("dash=invoice&metric=lines&product=" + encodeURIComponent("yb:BX122")),
    { scope: scope }
  );
  const bare = await loadInvoiceDrilldown(req("dash=invoice&metric=lines&product=BX122"), { scope: scope });
  assert.equal(tagged.grain, "lines");
  assert.equal(bare.grain, "lines");
  assert.equal(tagged.totalRows, 1);
  assert.equal(bare.totalRows, 1);
  assert.deepEqual(tagged.rows, bare.rows);
  assert.equal(tagged.rows.length, 1);
  assert.equal(tagged.rows[0].prod, "BX122");
  assert.equal(tagged.rows[0].invoiceNum, "INV-122");
});
