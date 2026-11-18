import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { buildTenantScope } from "../tenant-scope";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const AA_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const AA = { id: AA_ID, tag: "aa", name: "AA" };

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      throw new Error(SENTINEL);
    },
    parseYearMonth: parseYearMonth,
  },
});

test("loadEligibleOpenArInvoices SQL sentinel never appears in the 200 error field", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const { loadEligibleOpenArInvoices } = await import("./loadEligibleInvoices.ts");
    const scope = buildTenantScope({
      tenants: [AA],
      salesmanByTenant: { aa: null },
      mode: "single",
    });
    const loaded = await loadEligibleOpenArInvoices({
      companyTag: "aa",
      tenantTags: scope.tenantTags,
      scope: scope,
    });
    const dumped = JSON.stringify(loaded);
    assert.equal(loaded.error, "Failed to load eligible open AR invoices.");
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
  }
});
