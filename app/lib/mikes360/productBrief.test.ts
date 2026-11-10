import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProduct360Brief, productLetterFromSales, reconcileProductStockWarning } from "./productBrief";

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

test("unknown on-hand is not a stockout, and a positive card quantity clears OH 0", function () {
  const selling = buildProduct360Brief({
    name: "BX122",
    product: "BX122",
    productLine: "Wire",
    priceGroup: "A",
    vendor: "Vendor",
    letter: "B",
    ytd: 40000,
    lytd: 10000,
    growthPct: 10,
    gp: 8000,
    gpLy: 2000,
    gpPct: 20,
    invoices: 12,
    units: 100,
    customers: 4,
    inventoryValue: 0,
    onHand: null,
    gmroi: null,
    turns: null,
    shortValue: 0,
    shortQty: 0,
    returnSales: 0,
    returnPct: null,
    openOrderSales: 0,
    openOrders: 0,
    hrefs: hrefs,
  });
  assert.equal(selling.risks.some(function (row) { return row.id === "zero-oh"; }), false);
  const falseBrief = buildProduct360Brief({
    name: "BX122",
    product: "BX122",
    productLine: "Wire",
    priceGroup: "A",
    vendor: "Vendor",
    letter: "B",
    ytd: 40000,
    lytd: 10000,
    growthPct: 10,
    gp: 8000,
    gpLy: 2000,
    gpPct: 20,
    invoices: 12,
    units: 100,
    customers: 4,
    inventoryValue: 0,
    onHand: 0,
    gmroi: null,
    turns: null,
    shortValue: 0,
    shortQty: 0,
    returnSales: 0,
    returnPct: null,
    openOrderSales: 0,
    openOrders: 0,
    hrefs: hrefs,
  });
  assert.ok(falseBrief.risks.some(function (row) { return row.id === "zero-oh"; }));
  const cleared = reconcileProductStockWarning(falseBrief, {
    onHand: 100500,
    ytd: 40000,
    inventoryHref: hrefs.inventory,
    product: "BX122",
  });
  const blob = JSON.stringify(cleared).toLowerCase();
  assert.equal(/zero on hand|oh 0/.test(blob), false);
  const stillOut = reconcileProductStockWarning(falseBrief, {
    onHand: 0,
    ytd: 40000,
    inventoryHref: hrefs.inventory,
    product: "BX122",
  });
  assert.ok(stillOut && stillOut.risks.some(function (row) { return row.id === "zero-oh" && row.metric.indexOf("OH 0") === 0; }));
});

test("stockout reconcile keeps every action href and scopes margin/orders", function () {
  const scopedHrefs = {
    invoices: "/invoice-dash/drilldown?year=2026&tenant=yb&product=yb%3ABX122",
    topProducts: "/invoice-dash/top-products?year=2026&tenant=yb&product=yb%3ABX122",
    margin: "/invoice-dash/margin?year=2026&tenant=yb&product=yb%3ABX122",
    inventory: "/inventory-dash/overview?year=2026&tenant=yb&prod=yb%3ABX122",
    gmroi: "/inventory-dash/gmroi?year=2026&tenant=yb&prod=yb%3ABX122",
    shorts: "/inventory-dash/shorts?year=2026&tenant=yb&prod=yb%3ABX122",
    returns: "/returns-dash/products?year=2026&tenant=yb&product=yb%3ABX122",
    orders: "/open-order-dash/orders?year=2026&tenant=yb&product=yb%3ABX122",
  };
  const brief = buildProduct360Brief({
    name: "BX122",
    product: "BX122",
    productLine: "Wire",
    priceGroup: "A",
    vendor: "Vendor",
    letter: "B",
    ytd: 40000,
    lytd: 10000,
    growthPct: 10,
    gp: 4000,
    gpLy: 2000,
    gpPct: 10,
    invoices: 12,
    units: 100,
    customers: 4,
    inventoryValue: 0,
    onHand: 0,
    gmroi: null,
    turns: null,
    shortValue: 0,
    shortQty: 0,
    returnSales: 0,
    returnPct: null,
    openOrderSales: 2100,
    openOrders: 3,
    hrefs: scopedHrefs,
  });
  const out = reconcileProductStockWarning(brief, {
    onHand: 0,
    ytd: 40000,
    inventoryHref: scopedHrefs.inventory,
    product: "BX122",
    hrefs: scopedHrefs,
  });
  assert.ok(out);
  assert.ok(out.actions.length);
  for (let i = 0; i < out.actions.length; i++) {
    assert.ok(String(out.actions[i].href || "").trim(), out.actions[i].label);
  }
  const margin = out.actions.find(function (row) {
    return row.label.indexOf("Review invoice margin on this SKU") >= 0;
  });
  const orders = out.actions.find(function (row) {
    return row.label.indexOf("Open outstanding orders for this SKU") >= 0;
  });
  assert.ok(margin);
  assert.match(margin.href, /\/invoice-dash\/margin/);
  assert.match(margin.href, /product=/);
  assert.ok(orders);
  assert.match(orders.href, /product=yb%3ABX122/);
});
