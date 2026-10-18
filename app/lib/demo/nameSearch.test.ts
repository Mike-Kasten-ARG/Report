import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  filterCustomerSearchRows,
  filterProductLineSearchRows,
  filterSalesmanSearchRows,
  filterVendorSearchRows,
  identityMatchesSearch,
  isNumericIdentityQuery,
} from "./nameSearch";
import { overlayCustomerName, overlayProductLine, overlaySalesmanName, overlayVendorName } from "./overlay";

const CUST = "0000189";
const REAL_CUSTOMER = "M.R. ELECTRIC";
const VENDOR = "EATONCORPORATION";
const SALESMAN = "NATHAN WEISS";
const LINE = "EATON";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("numeric identity queries stay digits-only", function () {
  assert.equal(isNumericIdentityQuery("0000189"), true);
  assert.equal(isNumericIdentityQuery("189"), true);
  assert.equal(isNumericIdentityQuery("Vale"), false);
  assert.equal(isNumericIdentityQuery("M.R. ELECTRIC"), false);
  assert.equal(isNumericIdentityQuery("EATON"), false);
});

test("Demo customer name search matches disguised names only — fails on real-name LIKE", function () {
  const rows = [{ cust: CUST, name: REAL_CUSTOMER }];
  const disguised = overlayCustomerName(CUST);
  assert.notEqual(disguised, REAL_CUSTOMER);
  assert.match(disguised, /Vale|Wholesale|Co|[A-Za-z]{3,}/);

  assert.deepEqual(filterCustomerSearchRows(rows, REAL_CUSTOMER, true), []);
  assert.deepEqual(filterCustomerSearchRows(rows, "M.R.", true), []);
  assert.deepEqual(filterCustomerSearchRows(rows, "ELECTRIC", true), []);

  const byDisguised = filterCustomerSearchRows(rows, disguised, true);
  assert.equal(byDisguised.length, 1);
  assert.equal(byDisguised[0].cust, CUST);

  const token = disguised.split(" ")[0];
  assert.ok(token.length >= 3);
  const byToken = filterCustomerSearchRows(rows, token, true);
  assert.equal(byToken.length, 1);
  assert.equal(byToken[0].cust, CUST);

  assert.equal(filterCustomerSearchRows(rows, CUST, true)[0].cust, CUST);
  assert.equal(filterCustomerSearchRows(rows, "189", true)[0].cust, CUST);
});

test("non-Demo customer search still matches the real name", function () {
  const rows = [{ cust: CUST, name: REAL_CUSTOMER }];
  const hit = filterCustomerSearchRows(rows, REAL_CUSTOMER, false);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].cust, CUST);
  assert.equal(filterCustomerSearchRows(rows, "electric", false)[0].cust, CUST);
  assert.equal(filterCustomerSearchRows(rows, overlayCustomerName(CUST).split(" ")[0], false).length, 0);
});

test("Demo salesman / vendor / product-line pickers match disguised names only", function () {
  const vendorRows = [{ vendor: VENDOR, name: VENDOR }];
  const salesmanRows = [{ id: SALESMAN, name: SALESMAN }];
  const lineRows = [{ id: LINE, name: LINE }];

  assert.deepEqual(filterVendorSearchRows(vendorRows, VENDOR, true), []);
  assert.equal(filterVendorSearchRows(vendorRows, overlayVendorName(VENDOR), true)[0].vendor, VENDOR);
  assert.equal(filterVendorSearchRows(vendorRows, VENDOR, false)[0].vendor, VENDOR);

  assert.deepEqual(filterSalesmanSearchRows(salesmanRows, SALESMAN, true), []);
  assert.equal(filterSalesmanSearchRows(salesmanRows, overlaySalesmanName(SALESMAN), true)[0].id, SALESMAN);
  assert.equal(filterSalesmanSearchRows(salesmanRows, SALESMAN, false)[0].id, SALESMAN);

  assert.deepEqual(filterProductLineSearchRows(lineRows, LINE, true), []);
  assert.equal(filterProductLineSearchRows(lineRows, overlayProductLine(LINE), true)[0].id, LINE);
  assert.equal(filterProductLineSearchRows(lineRows, LINE, false)[0].id, LINE);
});

test("old Demo matcher that also hits the real name is the existence oracle", function () {
  const disguised = overlayCustomerName(CUST);
  const oldMatch = function (needle: string) {
    const n = needle.toLowerCase();
    return REAL_CUSTOMER.toLowerCase().indexOf(n) >= 0 || disguised.toLowerCase().indexOf(n) >= 0;
  };
  assert.equal(oldMatch(REAL_CUSTOMER), true);
  assert.equal(
    identityMatchesSearch({
      needle: REAL_CUSTOMER,
      demo: true,
      displayName: disguised,
      rawId: CUST,
      rawName: REAL_CUSTOMER,
    }),
    false
  );
});

test("360 customer search and Demo pickers wire the disguised-name filter", function () {
  const lists = read("app/lib/mikes360/lists.ts");
  const route = read("app/api/mikes-360/customers/route.ts");
  const entity = read("app/components/EntityChooser.tsx");
  const vendor = read("app/components/VendorChooser.tsx");
  const salesman = read("app/components/SalesmanFilter.tsx");
  const filters = read("app/components/OpenOrderControls.tsx");
  const productLine = read("app/mikes-360/product-line/page.tsx");
  assert.match(lists, /filterCustomerSearchRows/);
  assert.match(lists, /isNumericIdentityQuery/);
  assert.match(lists, /matchRealName/);
  assert.match(route, /sessionDemoEnabled/);
  assert.match(entity, /identityMatchesSearch/);
  assert.match(vendor, /identityMatchesSearch/);
  assert.doesNotMatch(vendor, /row\.name\.toLowerCase\(\)\.indexOf\(needle\)/);
  assert.match(salesman, /identityMatchesSearch/);
  assert.match(filters, /identityMatchesSearch/);
  assert.match(productLine, /overlayProductLinePickerLabel\(id\)/);
  assert.match(productLine, /rawName \|\| overlayProductLinePickerLabel\(id\)/);
});
