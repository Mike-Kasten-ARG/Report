import test from "node:test";
import assert from "node:assert/strict";
import {
  ANNUALIZE_12W,
  annualizedCogsTurns,
  annualizedGmroi,
  annualizedTurns,
  cogs12w,
  daysInventory,
  gmPct,
  periodGmroi,
  ratioOrInfinite,
  skuInventoryRatios,
} from "./inventoryRatios";

test("12-week annualize factor matches Inventory Overview (52/12)", function () {
  assert.equal(ANNUALIZE_12W, 52 / 12);
});

test("sales turns match Overview rank table: (sales × 52/12) / stock value", function () {
  const sales = 1200;
  const inv = 400;
  const got = annualizedTurns(sales, inv);
  assert.equal(got.infinite, false);
  assert.equal(got.value, (sales * (52 / 12)) / inv);
});

test("GMROI is annualized invoice GP / stock value", function () {
  const gp = 300;
  const inv = 400;
  const got = annualizedGmroi(gp, inv);
  assert.equal(got.infinite, false);
  assert.equal(got.value, (gp * (52 / 12)) / inv);
});

test("GMROI identity: annualized GMROI = GM% × sales turns", function () {
  const sales = 800;
  const gp = 200;
  const inv = 500;
  const turns = annualizedTurns(sales, inv).value;
  const gmroi = annualizedGmroi(gp, inv).value;
  assert.ok(turns != null && gmroi != null);
  assert.ok(Math.abs(gmroi - gmPct(gp, sales)! * turns) < 1e-10);
});

test("period GMROI is not annualized (GL-shaped GP / inventory)", function () {
  const gp = 250;
  const inv = 1000;
  assert.equal(periodGmroi(gp, inv).value, 0.25);
  assert.notEqual(periodGmroi(gp, inv).value, annualizedGmroi(gp, inv).value);
});

test("zero inventory with sales or GP is infinite, not a made-up number", function () {
  assert.deepEqual(annualizedTurns(100, 0), { value: null, infinite: true });
  assert.deepEqual(annualizedGmroi(40, 0), { value: null, infinite: true });
  assert.deepEqual(ratioOrInfinite(0, 0), { value: 0, infinite: false });
});

test("COGS turns use sales − GP (invoice-implied COGS)", function () {
  const sales = 1000;
  const gp = 250;
  const inv = 200;
  assert.equal(cogs12w(sales, gp), 750);
  const got = annualizedCogsTurns(sales, gp, inv);
  assert.equal(got.value, (750 * (52 / 12)) / inv);
});

test("DIO is 365 / turns when turns are positive", function () {
  assert.equal(daysInventory(null), null);
  assert.equal(daysInventory(0), null);
  assert.equal(daysInventory(10), 36.5);
});

test("skuInventoryRatios rolls the same fields the dash shows", function () {
  const row = skuInventoryRatios({ sales12w: 120, gp12w: 30, inventoryValue: 90 });
  assert.equal(row.gmPct, 0.25);
  assert.equal(row.turns, (120 * (52 / 12)) / 90);
  assert.equal(row.gmroi, (30 * (52 / 12)) / 90);
  assert.equal(row.periodGmroi, 30 / 90);
  assert.equal(row.cogs12w, 90);
  assert.equal(row.turnsInfinite, false);
  assert.equal(row.gmroiInfinite, false);
});
