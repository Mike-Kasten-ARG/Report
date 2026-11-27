import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_PRICING_SETTINGS,
  linePrice,
  monthlyPayment,
  optionTotals,
  repairVsReplaceAdvice,
  type PricedLine,
  type PricingCatalog,
} from "./_d_contract_shims";

const settings = DEFAULT_PRICING_SETTINGS;

const catalog: PricingCatalog = {
  parts: {
    "P-CAP-455": {
      id: "P-CAP-455",
      sku: "CAP-455-440",
      name: "Dual run capacitor, 45/5 MFD 440V",
      cost: 14,
      price: 165,
      laborHours: 0.5,
      unit: null,
    },
    "P-CON-30": {
      id: "P-CON-30",
      sku: "CON-2P-30",
      name: "Contactor, 2-pole 30A 24V coil",
      cost: 18,
      price: 175,
      laborHours: 0.5,
      unit: null,
    },
    "P-CFM-14": {
      id: "P-CFM-14",
      sku: "MTR-CF-14",
      name: "Condenser fan motor, 1/4 HP 825 RPM",
      cost: 92,
      price: 285,
      laborHours: 1,
      unit: null,
    },
    "P-R410": {
      id: "P-R410",
      sku: "REF-410A",
      name: "R-410A refrigerant",
      cost: 18,
      price: 95,
      laborHours: 0.5,
      unit: "lb",
    },
    "P-CMP-3T": {
      id: "P-CMP-3T",
      sku: "CMP-SCR-36",
      name: "Scroll compressor, 3-ton R-410A",
      cost: 640,
      price: 1450,
      laborHours: 4,
      unit: null,
    },
    "P-FD-3T": {
      id: "P-FD-3T",
      sku: "FD-38-LL",
      name: "Filter drier, 3/8 in liquid line",
      cost: 16,
      price: 110,
      laborHours: 0.75,
      unit: null,
    },
  },
  models: {
    "EQ-AC36": {
      id: "EQ-AC36",
      sku: "TC16-36",
      brand: "ThermaCore",
      name: "3-ton 16 SEER2 condenser",
      cost: 2150,
      price: 5400,
      installHours: 8,
      warrantyText: "10-yr parts, 2-yr labor",
    },
  },
  bom: {},
  services: {
    "S-DIAG": { id: "S-DIAG", sku: "SVC-DIAG", name: "Diagnostic service call", cost: 0, price: 89, laborHours: 1 },
    "S-PERMIT": { id: "S-PERMIT", sku: "SVC-PRMT", name: "Permit and inspection", cost: 95, price: 150, laborHours: 0 },
    "S-HAUL": {
      id: "S-HAUL",
      sku: "SVC-HAUL",
      name: "Remove and dispose of old equipment",
      cost: 30,
      price: 125,
      laborHours: 0.5,
    },
  },
};

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

const repairLines: PricedLine[] = [
  { kind: "service", serviceId: "S-DIAG", qty: 1 },
  {
    kind: "assembly",
    modelId: "EQ-AC36",
    mode: "repair",
    parts: { "P-CAP-455": 1, "P-CON-30": 1, "P-CFM-14": 1, "P-R410": 2 },
  },
];

const majorLines: PricedLine[] = [
  { kind: "service", serviceId: "S-DIAG", qty: 1 },
  {
    kind: "assembly",
    modelId: "EQ-AC36",
    mode: "repair",
    parts: { "P-CMP-3T": 1, "P-CAP-455": 1, "P-CON-30": 1, "P-CFM-14": 1, "P-FD-3T": 1, "P-R410": 8 },
  },
];

const replaceLines: PricedLine[] = [
  { kind: "assembly", modelId: "EQ-AC36", mode: "full", parts: {} },
  { kind: "service", serviceId: "S-PERMIT", qty: 1 },
  { kind: "service", serviceId: "S-HAUL", qty: 1 },
];

test("EST-3101 Repair totals $1,323.55 at 145/52/7%", function () {
  const totals = optionTotals({ lines: repairLines, discountPct: 0 }, catalog, settings);
  assert.equal(money(totals.total), 1323.55);
  assert.equal(money(totals.hrs), 3.5);
});

test("EST-3101 Major repair totals $4,291.40", function () {
  const totals = optionTotals({ lines: majorLines, discountPct: 0 }, catalog, settings);
  assert.equal(money(totals.total), 4291.4);
});

test("EST-3101 Replace totals $6,852.35 with 5% discount", function () {
  const totals = optionTotals({ lines: replaceLines, discountPct: 5 }, catalog, settings);
  assert.equal(money(totals.total), 6852.35);
});

test("refrigerant labor hours stay flat across pounds", function () {
  const one = linePrice({ kind: "part", partId: "P-R410", qty: 1 }, catalog, settings);
  const eight = linePrice({ kind: "part", partId: "P-R410", qty: 8 }, catalog, settings);
  assert.equal(one.hrs, 0.5);
  assert.equal(eight.hrs, 0.5);
  assert.equal(money(eight.price - one.price), 95 * 7);
});

test("repair-vs-replace leans replace when ratio >= 50% or age×cost > $5000", function () {
  const advice = repairVsReplaceAdvice(
    { kind: "assembly", modelId: "EQ-AC36", mode: "repair", parts: { "P-CMP-3T": 1 } },
    catalog,
    settings,
    2014,
    2026
  );
  assert.ok(advice);
  assert.equal(advice && advice.leanReplace, true);
});

test("example monthly payment is total × r / (1 − (1+r)^−n)", function () {
  const monthly = monthlyPayment(1323.55, settings);
  assert.ok(monthly > 27 && monthly < 29);
});
