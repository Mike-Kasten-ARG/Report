/**
 * Demo /api/mikes-360/customers?q= existence oracle.
 * Old searchCustomersLite LIKE'd real cust_nm, then the overlay rewrote the
 * label — so "M.R. ELECTRIC" returned 0000189 as a disguised name, and the
 * disguised name itself missed.
 */
import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "../parseYearMonth";
import { overlayCustomerName } from "../demo/overlay";

const CUST = "0000189";
const REAL_NAME = "M.R. ELECTRIC";

const sqlCalls: { strings: string[]; values: unknown[] }[] = [];

function warehouseRow() {
  return { cust: CUST, name: REAL_NAME };
}

function likeNeedle(values: unknown[]) {
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (typeof value === "string" && value.indexOf("%") >= 0 && value !== "%%") {
      return value.replace(/%/g, "").toLowerCase();
    }
  }
  return "";
}

function createSql() {
  return function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      sqlCalls.push({ strings: [strings], values: values });
      return Promise.resolve([]);
    }
    const parts = Array.from(strings);
    sqlCalls.push({ strings: parts, values: values });
    const needle = likeNeedle(values);
    if (!needle) return Promise.resolve([warehouseRow()]);
    const row = warehouseRow();
    if (row.cust.toLowerCase().indexOf(needle) >= 0 || row.name.toLowerCase().indexOf(needle) >= 0) {
      return Promise.resolve([row]);
    }
    return Promise.resolve([]);
  };
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
    parseYearMonth: parseYearMonth,
  },
});

let searchCustomersLite: typeof import("./lists").searchCustomersLite;

before(async function () {
  ({ searchCustomersLite } = await import("./lists"));
});

afterEach(function () {
  sqlCalls.length = 0;
});

function searchRequest() {
  return new Request("http://local.test/api/mikes-360/customers");
}

test("Demo real-name query returns nothing; disguised name finds the customer", async function () {
  const disguised = overlayCustomerName(CUST);
  assert.notEqual(disguised, REAL_NAME);

  const ybScope = { tenantTags: ["yb"] };
  const realHits = await searchCustomersLite(searchRequest(), "yb", REAL_NAME, 80, null, true, ybScope);
  assert.deepEqual(realHits, []);

  const disguisedHits = await searchCustomersLite(searchRequest(), "yb", disguised, 80, null, true, ybScope);
  assert.equal(disguisedHits.length, 1);
  assert.equal(disguisedHits[0].cust, CUST);

  const token = disguised.split(" ")[0];
  const tokenHits = await searchCustomersLite(searchRequest(), "yb", token, 80, null, true, ybScope);
  assert.equal(tokenHits.length, 1);
  assert.equal(tokenHits[0].cust, CUST);

  const usedLikeOnName = sqlCalls.some(function (call) {
    return call.strings.join(" ").indexOf("cust_nm") >= 0 && likeNeedle(call.values) === REAL_NAME.toLowerCase();
  });
  assert.equal(usedLikeOnName, false);
});

test("non-Demo real-name query still finds the customer", async function () {
  const hits = await searchCustomersLite(searchRequest(), "yb", REAL_NAME, 80, null, false, { tenantTags: ["yb"] });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].cust, CUST);
  assert.equal(hits[0].name, REAL_NAME);
});

test("Demo numeric customer-number search still finds the customer", async function () {
  const hits = await searchCustomersLite(searchRequest(), "yb", CUST, 80, null, true, { tenantTags: ["yb"] });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].cust, CUST);
});
