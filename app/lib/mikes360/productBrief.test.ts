import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProduct360Brief, productLetterFromSales } from "./productBrief";

const hrefs = {
  invoices: "/invoice-dash/drilldown?product=WIRE-1",
  topProducts: "/invoice-dash/top-products",
  margin: "/invoice-dash/margin",
  inventory: "/inventory-dash/overview?prod=WIRE-1",
  gmroi: "/inventory-dash/gmroi?prod=WIRE-1",
  shorts: "/inventory-dash/shorts?prod=WIRE-1",
  returns: "/returns-dash/products?product=WIRE-1",
  orders: "/open-order-dash/orders",
};

test("productLetterFromSales stays unscored with no billed year", function () {
  const grade = productLetterFromSales(null, null, 0);
  assert.equal(grade.letter, "—");
});

test("product 360 brief stays grounded for a strained SKU", function () {
  const brief = buildProduct360Brief({
    name: "THHN 12 AWG",
    product: "WIRE-1",
    productLine: "Wire",
    priceGroup: "A",
    vendor: "Southwire",
    letter: "D",
    ytd: 80000,
    lytd: 120000,
    growthPct: -33.3,
    gp: 8000,
    gpLy: 18000,
    gpPct: 10,
    invoices: 40,
    units: 900,
    customers: 12,
    inventoryValue: 22000,
    onHand: 40,
    gmroi: 0.4,
    turns: 0.6,
    shortValue: 5400,
    shortQty: 80,
    returnSales: 9000,
    returnPct: 11,
    openOrderSales: 2100,
    openOrders: 3,
    hrefs: hrefs,
  });
  const blob = JSON.stringify(brief).toLowerCase();
  assert.ok(brief.health);
  assert.ok(brief.headline);
  assert.ok(Array.isArray(brief.drivers) && brief.drivers.length >= 2 && brief.drivers.length <= 4);
  assert.equal(brief.actions.length, 3);
  assert.ok(brief.followUps.length >= 3);
  assert.ok(brief.risks.length);
  assert.equal(/sync gap|extract freshness|missing warehouse/.test(blob), false);
  assert.ok(brief.followUps.map(function (row) { return row.question; }).join(" ").indexOf("WIRE-1") >= 0);
});
