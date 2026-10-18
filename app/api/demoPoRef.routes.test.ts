/**
 * Route-level Demo leak: AP open poRef comes straight from po_ref and
 * must be scrubbed against the tenant's full vendor/customer maps.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../lib/parseYearMonth";
import { overlayVendorAlias } from "../lib/demo/overlay";
import { readHandlerResponse } from "../lib/auth/salesmanScopeRouteHarness";

async function resetCaches() {
  const { resetProductLineCandidateCacheForTests } = await import("../lib/demo/resolveIdentityFilter");
  resetProductLineCandidateCacheForTests();
}

const ROW_VENDOR = "3M";
const OTHER_VENDOR = "ALL STAR LIGHTING";
const NUMERIC_REF = "4500123";
const VENDORS = [ROW_VENDOR, OTHER_VENDOR, "EATON"];

type SqlCall = { strings: string[]; values: unknown[] };
const sqlCalls: SqlCall[] = [];
const sessionBox: { current: { user: Record<string, unknown> } | null } = { current: null };

function baseUser(forceDemo: boolean) {
  return {
    user: {
      userId: forceDemo ? "demo-user" : "admin-user",
      username: forceDemo ? "Demo" : "admin",
      isMaster: false,
      forceDemo: forceDemo,
      tenantId: "11111111-1111-1111-1111-111111111111",
      tenantCompanyTag: "yb",
      tenantName: "Y&B",
      allowedTenantIds: ["11111111-1111-1111-1111-111111111111"],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

function apOpenRows() {
  return [
    {
      invoice_num: "AP-1",
      inv_date: "2026-01-15",
      due_date: "2026-02-15",
      vendor_num: "100",
      vendor: ROW_VENDOR,
      branch: "1",
      terms: "N30",
      po_ref: OTHER_VENDOR,
      age_bucket: "0-30",
      due_bucket: "Current",
      status: "Current",
      total_amount: 80,
      balance: 50,
      disc_amt: 0,
      total_rows: 2,
      total_balance: 62,
      total_disc: 0,
    },
    {
      invoice_num: "AP-2",
      inv_date: "2026-01-16",
      due_date: "2026-02-16",
      vendor_num: "100",
      vendor: ROW_VENDOR,
      branch: "1",
      terms: "N30",
      po_ref: NUMERIC_REF,
      age_bucket: "0-30",
      due_bucket: "Current",
      status: "Current",
      total_amount: 20,
      balance: 12,
      disc_amt: 0,
      total_rows: 2,
      total_balance: 62,
      total_disc: 0,
    },
  ];
}

function rowsForSql(sqlText: string) {
  if (/SELECT DISTINCT/i.test(sqlText) && /as cust_num/i.test(sqlText)) {
    return [{ cust_num: "0000189", name: "PINNACLEELECTRIC" }];
  }
  if (/SELECT DISTINCT/i.test(sqlText) && /as label/i.test(sqlText)) {
    if (/cust_nm|shipto|nte_quotes|nte_accounting_open_ar|nte_accounting_payments_ar/i.test(sqlText)) {
      return [{ label: "PINNACLEELECTRIC" }];
    }
    return VENDORS.map(function (label) {
      return { label: label };
    });
  }
  if (/nte_accounting_open_ap/i.test(sqlText)) {
    return apOpenRows();
  }
  return [];
}

function createSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    return Promise.resolve(rowsForSql(parts.join("")));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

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

mock.module(new URL("../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://demo-poref-route-test";

type Handler = (request: Request) => Promise<Response>;
const handlers: { drilldown?: Handler } = {};

before(async function () {
  const drilldown = await import("./drilldown/route.ts");
  handlers.drilldown = drilldown.GET as Handler;
});

afterEach(async function () {
  sqlCalls.length = 0;
  sessionBox.current = null;
  await resetCaches();
});

function req(query: string) {
  return new Request("http://local.test/api/drilldown" + (query.charAt(0) === "?" ? query : "?" + query));
}

test("Demo AP open poRef that equals another vendor name is scrubbed; numeric refs pass through", async function () {
  const otherAlias = overlayVendorAlias(OTHER_VENDOR);
  sessionBox.current = baseUser(true);
  const demo = await readHandlerResponse(await handlers.drilldown!(req("dash=ap-open")));
  assert.equal(demo.status, 200, JSON.stringify(demo.body && demo.body.error));
  const rows = Array.isArray(demo.body.rows) ? demo.body.rows : [];
  assert.equal(rows.length, 2);
  assert.equal(rows[0].poRef, otherAlias);
  assert.notEqual(rows[0].poRef, OTHER_VENDOR);
  assert.equal(String(JSON.stringify(demo.body)).indexOf(OTHER_VENDOR), -1);
  assert.equal(rows[1].poRef, NUMERIC_REF);
});

test("non-Demo AP open poRef keeps the warehouse vendor name and numeric ref", async function () {
  sessionBox.current = baseUser(false);
  const admin = await readHandlerResponse(await handlers.drilldown!(req("dash=ap-open")));
  assert.equal(admin.status, 200, JSON.stringify(admin.body && admin.body.error));
  const rows = Array.isArray(admin.body.rows) ? admin.body.rows : [];
  assert.equal(rows.length, 2);
  assert.equal(rows[0].poRef, OTHER_VENDOR);
  assert.equal(rows[1].poRef, NUMERIC_REF);
});
