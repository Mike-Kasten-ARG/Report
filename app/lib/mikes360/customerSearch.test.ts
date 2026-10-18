import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CUSTOMER_360_FAVORITES_KEY,
  CUSTOMER_360_RECENT_KEY,
  CUSTOMER_SEARCH_LIMIT,
  clampCustomerSearchLimit,
  customer360RowLabel,
  customerPickerKey,
  customerSearchNeedle,
  escapeLikePattern,
  isFavoriteCustomer,
  readCustomerPickerList,
  rememberRecentCustomer,
  toggleFavoriteCustomer,
  virtualListWindow,
} from "./customerSearch";

test("customer 360 row shows # and name together", function () {
  assert.equal(customer360RowLabel("1001", "Acme Electric"), "#1001  Acme Electric");
  assert.equal(customer360RowLabel("1001", "1001"), "#1001");
  assert.equal(customer360RowLabel("", "Acme"), "Acme");
});

test("search helpers clamp and escape", function () {
  assert.equal(clampCustomerSearchLimit(null), 40);
  assert.equal(clampCustomerSearchLimit(undefined), 40);
  assert.equal(clampCustomerSearchLimit(""), 40);
  assert.equal(clampCustomerSearchLimit("nope"), 40);
  assert.equal(clampCustomerSearchLimit(400), CUSTOMER_SEARCH_LIMIT);
  assert.equal(clampCustomerSearchLimit(0), 1);
  assert.equal(customerSearchNeedle("  acme "), "acme");
  assert.equal(escapeLikePattern("100%_\\"), "100\\%\\_\\\\");
});

test("recent and favorites stay scoped and capped", function () {
  const store: Record<string, string> = {};
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key: string, value: string) {
      store[key] = String(value);
    },
    removeItem(key: string) {
      delete store[key];
    },
    clear() {
      Object.keys(store).forEach(function (key) {
        delete store[key];
      });
    },
    key() {
      return null;
    },
    get length() {
      return Object.keys(store).length;
    },
  } as Storage;

  rememberRecentCustomer("t1", { cust: "1", name: "One" });
  rememberRecentCustomer("t1", { cust: "2", name: "Two" });
  rememberRecentCustomer("t1", { cust: "1", name: "One again" });
  const recent = readCustomerPickerList(customerPickerKey(CUSTOMER_360_RECENT_KEY, "t1"));
  assert.deepEqual(
    recent.map(function (row) {
      return row.cust;
    }),
    ["1", "2"]
  );
  assert.equal(recent[0].name, "One again");
  assert.deepEqual(readCustomerPickerList(customerPickerKey(CUSTOMER_360_RECENT_KEY, "t2")), []);

  toggleFavoriteCustomer("t1", { cust: "9", name: "Fav" });
  assert.equal(isFavoriteCustomer("t1", "9"), true);
  toggleFavoriteCustomer("t1", { cust: "9", name: "Fav" });
  assert.equal(isFavoriteCustomer("t1", "9"), false);
  assert.equal(readCustomerPickerList(customerPickerKey(CUSTOMER_360_FAVORITES_KEY, "t1")).length, 0);
});

test("virtual list only windows visible rows", function () {
  const win = virtualListWindow({
    count: 2000,
    rowHeight: 44,
    scrollTop: 440,
    viewportHeight: 176,
    overscan: 2,
  });
  assert.equal(win.start, 8);
  assert.equal(win.end, 16);
  assert.equal(win.offsetY, 352);
  assert.equal(win.height, 88000);
  assert.equal(win.end - win.start < 2000, true);
});

test("Customer 360 picker is search-first and virtualized", function () {
  const page = readFileSync(join(process.cwd(), "app/mikes-360/customer/page.tsx"), "utf8");
  const picker = readFileSync(join(process.cwd(), "app/components/mikes360/Customer360Picker.tsx"), "utf8");
  const load = readFileSync(join(process.cwd(), "app/lib/mikes360/customer360.ts"), "utf8");
  assert.match(page, /Customer360Picker/);
  assert.doesNotMatch(page, /CustomerChooser/);
  assert.match(picker, /data-testid="customer-360-search"/);
  assert.match(picker, /Recent/);
  assert.match(picker, /Favorites/);
  assert.match(picker, /Top accounts/);
  assert.match(picker, /VirtualCustomerList/);
  assert.doesNotMatch(load, /listCustomersLite/);
});
