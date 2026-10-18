/**
 * Salesman scope for Customer 360 variance.
 * Old loadCustomerVariance only called peekRequestSalesmanScope() — unbound peek
 * is unrestricted, so an SB salesman could read customer 0000189 (rep H).
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { resetRequestSalesmanScopeForTests } from "../auth/salesmanRequestScope";
import { FAIL_CLOSED_SALESMAN_SCOPE, type SalesmanScope } from "../auth/salesmanFilter";

const sqlCalls: { strings: string[]; values: unknown[] }[] = [];

function leakedRows() {
  const rows = [];
  for (let i = 0; i < 400; i++) {
    rows.push({
      product: "SKU-" + String(i + 1),
      description: "Product " + String(i + 1),
      product_line: i % 2 ? "WIRE" : "PIPE",
      customer_name: "M.R. ELECTRIC",
      ytd: i === 0 ? 672000 : 0,
      lytd: i === 0 ? 500000 : 0,
      invoices: 479,
    });
  }
  return rows;
}

function salesmanBinding(call: { strings: string[]; values: unknown[] }) {
  for (let i = 0; i < call.values.length; i++) {
    const after = call.strings[i + 1] || "";
    if (/^::text\s+IS NULL/i.test(after) && /slsman/i.test(after)) {
      return call.values[i] == null ? null : String(call.values[i]);
    }
  }
  return undefined;
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      sqlCalls.push({ strings: [strings], values: values });
      return Promise.resolve([]);
    }
    const parts = Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    const salesman = salesmanBinding({ strings: parts, values: values });
    if (salesman == null || salesman === "") return Promise.resolve(leakedRows());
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

const SB_SCOPE: SalesmanScope = { mode: "forced", userType: "salesman", assignedCodes: ["SB"] };
const MISSING_SCOPE: SalesmanScope = { mode: "forced", userType: "salesman", assignedCodes: [] };

let loadCustomerVariance: typeof import("./loadCustomerVariance").loadCustomerVariance;

before(async function () {
  ({ loadCustomerVariance } = await import("./loadCustomerVariance"));
});

afterEach(function () {
  resetRequestSalesmanScopeForTests();
  sqlCalls.length = 0;
});

function varianceRequest() {
  return new Request("http://local.test/api/mikes-360/customers/0000189/variance");
}

test("SB-scoped salesman gets empty/0 variance for customer 0000189 under H (peek unbound)", async function () {
  resetRequestSalesmanScopeForTests();
  const data = await loadCustomerVariance({
    request: varianceRequest(),
    companyTag: "yb",
    customer: "0000189",
    salesmanScope: SB_SCOPE,
    failClosed: true,
  });
  assert.equal(data.customer, "0000189");
  assert.equal(data.customerTotal.ytd, 0);
  assert.equal(data.customerTotal.lytd, 0);
  assert.equal(data.customerTotal.invoices, 0);
  assert.equal(data.customerTotal.products, 0);
  assert.equal(data.products.length, 0);
  for (let i = 0; i < sqlCalls.length; i++) {
    const bound = salesmanBinding(sqlCalls[i]);
    if (bound === undefined) continue;
    assert.notEqual(bound, null, "SB scope must not query unrestricted (salesman null)");
    assert.equal(String(bound).toLowerCase().indexOf("h") >= 0 && String(bound).toLowerCase() !== "sb", false);
    assert.ok(bound === "SB" || bound === "__none__", "expected SB or fail-closed sentinel, got " + bound);
  }
});

test("missing salesman scope fails closed to empty/0 (peek unbound)", async function () {
  resetRequestSalesmanScopeForTests();
  const data = await loadCustomerVariance({
    request: varianceRequest(),
    companyTag: "yb",
    customer: "0000189",
    salesmanScope: MISSING_SCOPE,
    failClosed: true,
  });
  assert.equal(data.customerTotal.ytd, 0);
  assert.equal(data.customerTotal.invoices, 0);
  assert.equal(data.customerTotal.products, 0);
  assert.equal(data.products.length, 0);
  assert.deepEqual(MISSING_SCOPE.assignedCodes, FAIL_CLOSED_SALESMAN_SCOPE.assignedCodes);
});

test("360 failClosed with no explicit scope and unbound peek returns empty/0", async function () {
  resetRequestSalesmanScopeForTests();
  const data = await loadCustomerVariance({
    request: varianceRequest(),
    companyTag: "yb",
    customer: "0000189",
    failClosed: true,
  });
  assert.equal(data.customerTotal.ytd, 0);
  assert.equal(data.customerTotal.invoices, 0);
  assert.equal(data.products.length, 0);
});
