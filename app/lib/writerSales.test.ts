import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { careFor, entryStatus, sameInitials, shapeWriterReport } from "./writerSales";

test("writer sales queries stay inside the tenant scope", function () {
  const source = readFileSync(new URL("./writerSales.ts", import.meta.url), "utf8");
  assert.equal(source.indexOf("nteScopeFrag") >= 0, true);
  assert.equal(source.indexOf("nteTenantFrag") >= 0, true);
  assert.equal(source.indexOf("getSql()") >= 0, false);
});

test("writer and salesman are the same person only when initials match exactly", function () {
  assert.equal(sameInitials("JC", "jc"), true);
  assert.equal(sameInitials(" JC ", "JC"), true);
  assert.equal(sameInitials("CW", "BF"), false);
  assert.equal(sameInitials("SK", "RSK"), false);
  assert.equal(sameInitials("", "JC"), false);
  assert.equal(sameInitials("JC", ""), false);
  assert.equal(sameInitials(null, null), false);
});

test("entry status separates salesmen who write every order from salesmen who write none", function () {
  assert.equal(entryStatus(4, 4), "enters-all");
  assert.equal(entryStatus(0, 9), "enters-none");
  assert.equal(entryStatus(2, 5), "partial");
  assert.equal(entryStatus(0, 0), "none");
});

test("customer care follows dollar amount, then order count", function () {
  assert.equal(careFor(80, 20, 1, 9), "salesman");
  assert.equal(careFor(10, 90, 8, 1), "writer");
  assert.equal(careFor(40, 40, 3, 1), "salesman");
  assert.equal(careFor(40, 40, 1, 6), "writer");
  assert.equal(careFor(15, 15, 2, 2), "split");
  assert.equal(careFor(0, 0, 0, 0), "none");
  assert.equal(careFor(-5, 40, 1, 2), "writer");
});

test("writer report splits self-entered sales and scales merchandise", function () {
  const raw = {
    window: { startDate: "2026-01-01", endDate: "2026-11-17" },
    writers: [
      { initials: "JC", writer: "John Cooper", writer_label: "John Cooper (JC)", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { initials: "CW", writer: "Colter Weaver", writer_label: "Colter Weaver (CW)", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
    ],
    salesmen: [
      { initials: "JC", salesman: "John Cooper", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { initials: "BF", salesman: "Barret Fisher", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
      { initials: "JR", salesman: "John Roberts", orders: 3, self_orders: 1, sales: 30, self_sales: 10 },
      { initials: "H", salesman: "HOUSE", orders: 8, self_orders: 0, sales: 80, self_sales: 0 },
    ],
    customers: [
      { customer: "Acme", cust_num: "100", orders: 4, self_orders: 4, sales: 100, self_sales: 100 },
      { customer: "Bright", cust_num: "200", orders: 6, self_orders: 0, sales: 50, self_sales: 0 },
    ],
    care: [
      { care: "salesman", customers: 1, orders: 4, sales: 100 },
      { care: "writer", customers: 2, orders: 6, sales: 50 },
    ],
    writerOptions: ["Barret Fisher (BF)", "Colter Weaver (CW)", "John Cooper (JC)", "John Roberts (JR)"],
    salesmanOptions: ["Barret Fisher", "John Cooper"],
  };

  const plain = shapeWriterReport(raw, null);
  assert.equal(plain.kpis.sales, 150);
  assert.equal(plain.kpis.selfSales, 100);
  assert.equal(plain.kpis.otherSales, 50);
  assert.equal(plain.kpis.orders, 10);
  assert.equal(plain.kpis.selfOrders, 4);
  assert.equal(plain.kpis.entersAllCount, 1);
  assert.equal(plain.kpis.entersNoneCount, 1);
  assert.equal(plain.kpis.partialCount, 1);
  assert.equal(plain.kpis.genericCount, 1);
  assert.equal(plain.entersAll[0].name, "John Cooper");
  assert.equal(plain.entersNone[0].name, "Barret Fisher");
  assert.equal(plain.entersNone[0].person, true);
  assert.equal(plain.salesmen[0].name, "Barret Fisher");
  assert.equal(plain.salesmen[plain.salesmen.length - 1].name, "HOUSE");
  assert.equal(plain.salesmen[plain.salesmen.length - 1].person, false);
  assert.equal(plain.entersNone[0].otherSales, 50);
  assert.equal(plain.writers[1].writerLabel, "Colter Weaver (CW)");
  assert.equal(plain.customers[1].care, "writer");
  assert.equal(plain.customers[1].careLabel, "Generic writer");
  assert.equal(plain.customers[0].careLabel, "Salesman");
  assert.equal(plain.care.writer.customers, 2);
  assert.equal(plain.care.salesman.sales, 100);
  assert.deepEqual(plain.catalogs.writers, ["Barret Fisher (BF)", "Colter Weaver (CW)", "John Cooper (JC)", "John Roberts (JR)"]);
  assert.equal(plain.window.endDate, "2026-11-17");

  const scaled = shapeWriterReport(raw, { window: { salesFactor: 2 } });
  assert.equal(scaled.kpis.sales, 300);
  assert.equal(scaled.kpis.selfSales, 200);
  assert.equal(scaled.kpis.otherSales, 100);
  assert.equal(scaled.kpis.orders, 10);
  assert.equal(scaled.writers[0].selfSales, 200);
  assert.equal(scaled.care.writer.sales, 100);
  assert.equal(scaled.kpis.selfPct, plain.kpis.selfPct);
});
