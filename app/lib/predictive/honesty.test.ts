import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COPY, formatForecastConfidence } from "../copy/format";
import type { WarehouseCell, ProductMeta, InventoryBundle } from "../inventoryLib";
import { makePrediction } from "./format";
import {
  COMPANY_DEMAND_TRANSFER_NOTE,
  NO_LOCATION_DEMAND_ACTION,
  TRANSFER_ACTION,
  hasPerWarehouseDemand,
  predictLocationImbalance,
} from "./inventory";
import {
  askMikePrediction,
  predictionHasConfidencePercent,
  publicPrediction,
  RULE_BASED_CONFIDENCE_EXPLAIN,
} from "./public";
import { confidenceBand } from "./rules";
import type { PredictContext } from "./types";

const UI_SURFACES = [
  "app/components/AskMike.tsx",
  "app/components/PredictionCredibility.tsx",
  "app/executive-overview/page.tsx",
  "app/lib/briefing/compose.ts",
  "app/lib/predictive/brief.ts",
  "app/lib/export/briefPdf.ts",
  "app/lib/askTools.ts",
  "app/lib/crm/askTools.ts",
];

function cell(partial: Partial<WarehouseCell> & { warehouse: string }): WarehouseCell {
  return {
    prod: "SKU1",
    warehouse: partial.warehouse,
    oh: partial.oh == null ? 0 : partial.oh,
    value: partial.value == null ? 0 : partial.value,
    unitCost: 2,
    onPo: 0,
    inbound: 0,
    outbound: 0,
    committed: 0,
    avail: partial.avail == null ? partial.oh || 0 : partial.avail,
    whseRank: "",
    overallRank: "A",
    avgWeekly: partial.avgWeekly,
  };
}

function product(avgWeekly: number): ProductMeta {
  return {
    prod: "SKU1",
    productLine: "A",
    priceGroup: "P",
    vendor: "V",
    overallRank: "A",
    avgWeekly: avgWeekly,
    peakWeekly: avgWeekly * 2,
    weeksSold: 8,
    revenue12w: 4000,
    gp12w: 800,
    units12w: 40,
    demandType: "Uniform Demand",
  };
}

function ctx(): PredictContext {
  return {
    request: new Request("https://local.test/api/predict"),
    companyTag: "yb",
    year: "2026",
    month: "10",
    salesman: "all",
    branch: "all",
  };
}

function bundle(cells: WarehouseCell[], avgWeekly: number): InventoryBundle {
  return {
    cells: cells,
    products: [product(avgWeekly)],
    weekly: [],
    asOf: "2026-10-17",
  };
}

test("confidence label mapping thresholds are High >= 75, Medium >= 50, else Low", function () {
  assert.equal(confidenceBand(100), "High");
  assert.equal(confidenceBand(75), "High");
  assert.equal(confidenceBand(74), "Med");
  assert.equal(confidenceBand(50), "Med");
  assert.equal(confidenceBand(49), "Low");
  assert.equal(formatForecastConfidence("High"), "Rule-based: High");
  assert.equal(formatForecastConfidence("Med"), "Rule-based: Medium");
  assert.equal(formatForecastConfidence("Low"), "Rule-based: Low");
});

test("public predictions never return a % confidence score", function () {
  const row = makePrediction({
    type: "churn",
    typeLabel: "Churn / at-risk customers",
    subjectKey: "100",
    title: "Forecast churn risk · Acme",
    forecast: "Acme looks quiet.",
    confidencePct: 98,
    drivers: ["Last invoice 70 days ago"],
    action: "Call the account.",
    href: "/mikes-360/customer?customer=100",
  });
  assert.equal(row.confidencePct, 98);
  const pub = publicPrediction(row);
  const ask = askMikePrediction(row);
  assert.equal(predictionHasConfidencePercent(pub), false);
  assert.equal(predictionHasConfidencePercent(ask), false);
  assert.equal(pub.confidence, "High");
  assert.equal(pub.confidenceKind, "rule-based");
  assert.equal(pub.confidenceExplain, RULE_BASED_CONFIDENCE_EXPLAIN);
  assert.equal(JSON.stringify(pub).indexOf("%") < 0, true);
  assert.equal(JSON.stringify(ask).indexOf("confidencePct") < 0, true);
  assert.equal(row.confidenceReason.indexOf("%") < 0, true);
  assert.equal(COPY.ruleBasedConfidenceExplain.indexOf("probability") >= 0, true);
});

test("UI and Ask Mike surfaces do not render numeric confidence percent", function () {
  for (let i = 0; i < UI_SURFACES.length; i++) {
    const src = readFileSync(UI_SURFACES[i], "utf8");
    assert.doesNotMatch(src, /confidencePct\s*\}\s*%/);
    assert.doesNotMatch(src, /confidencePct\)\s*\+\s*"%"/);
    assert.doesNotMatch(src, /String\(item\.confidencePct\)\s*\+\s*"%"/);
    assert.doesNotMatch(src, /confidencePct\}\s*%/);
    assert.equal(src.indexOf('confidencePct}%') < 0, true);
    assert.equal(src.indexOf('confidencePct) + "%"') < 0, true);
  }
});

test("warehouse transfer is suppressed when per-location demand is missing", function () {
  const cells = [
    cell({ warehouse: "01", oh: 80, value: 160, avail: 80 }),
    cell({ warehouse: "02", oh: 0, value: 0, avail: 0 }),
  ];
  assert.equal(hasPerWarehouseDemand(cells), false);
  const loc = predictLocationImbalance(ctx(), bundle(cells, 4));
  assert.equal(loc.skipReason, null);
  assert.ok(loc.items.length >= 1);
  assert.equal(loc.items[0].action, NO_LOCATION_DEMAND_ACTION);
  assert.equal(loc.items[0].action.indexOf("transfer") < 0, true);
  assert.ok(loc.items[0].drivers.indexOf(COMPANY_DEMAND_TRANSFER_NOTE) >= 0);
  assert.match(loc.items[0].forecast, /per-warehouse demand unavailable/);
});

test("warehouse transfer is suggested when location demand exists", function () {
  const cells = [
    cell({ warehouse: "01", oh: 80, value: 160, avail: 80, avgWeekly: 3 }),
    cell({ warehouse: "02", oh: 0, value: 0, avail: 0, avgWeekly: 2 }),
  ];
  assert.equal(hasPerWarehouseDemand(cells), true);
  const loc = predictLocationImbalance(ctx(), bundle(cells, 5));
  assert.equal(loc.skipReason, null);
  assert.ok(loc.items.length >= 1);
  assert.equal(loc.items[0].action, TRANSFER_ACTION);
  assert.match(loc.items[0].action, /warehouse transfer/);
  assert.equal(loc.items[0].drivers.indexOf(COMPANY_DEMAND_TRANSFER_NOTE) < 0, true);
});
