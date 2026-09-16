import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildProductLine360Brief,
  buildProductLine360Risks,
  productLineLetterGrade,
  type ProductLine360Snap,
} from "./productLineBrief";

function snap(partial: Partial<ProductLine360Snap>): ProductLine360Snap {
  return Object.assign(
    {
      name: "PIPE",
      score: 50,
      letter: "C",
      gradeLabel: "In line with last year",
      ytd: 100000,
      lytd: 100000,
      growthPct: 0,
      gp: 20000,
      gpLy: 20000,
      gpPct: 20,
      invoices: 40,
      skus: 12,
      customers: 8,
      inventoryValue: 50000,
      gmroi: 2,
      turns: 4,
      shortValue: 0,
      atRiskSkus: 0,
      returnSales: 0,
      topSkuName: "SKU-1",
      topSkuSales: 20000,
      topCustomerName: "Acme",
      topCustomerShare: 18,
      marginDropName: "",
      marginDrop: 0,
      hrefs: {
        invoices: "/invoice-dash/overview",
        topProducts: "/invoice-dash/top-products",
        margin: "/invoice-dash/margin",
        inventory: "/inventory-dash/overview",
        gmroi: "/inventory-dash/gmroi",
        shorts: "/inventory-dash/shorts",
        returns: "/returns-dash/products",
      },
    },
    partial
  );
}

test("productLineLetterGrade rewards growth and GP%", function () {
  const strong = productLineLetterGrade(20, 28);
  assert.equal(strong.letter, "A");
  const weak = productLineLetterGrade(-20, 8);
  assert.equal(weak.letter, "F");
});

test("YoY drop and shorts show up as product-line risks", function () {
  const risks = buildProductLine360Risks(
    snap({
      ytd: 80000,
      lytd: 120000,
      growthPct: -33.3,
      gpPct: 12,
      shortValue: 25000,
      atRiskSkus: 6,
    })
  );
  const ids = risks.map(function (row) {
    return row.id;
  });
  assert.ok(ids.indexOf("yoy") >= 0);
  assert.ok(ids.indexOf("gp") >= 0);
  assert.ok(ids.indexOf("shorts") >= 0);
});

test("buildProductLine360Brief keeps Ask Mike shape", function () {
  const brief = buildProductLine360Brief(
    snap({ score: 72, letter: "B", gradeLabel: "Solid mix vs last year", growthPct: 8, ytd: 110000, lytd: 100000 })
  );
  assert.equal(brief.health, "Healthy");
  assert.ok(brief.headline.indexOf("Healthy") === 0);
  assert.ok(brief.followUps.length >= 3);
  assert.ok(brief.actions.length >= 1);
  assert.ok(brief.text.length > 0);
});
