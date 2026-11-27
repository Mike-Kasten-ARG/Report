import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICING_SETTINGS,
  assemblyFullAmounts,
  clampDiscountPct,
  invoiceFromOption,
  invoiceFromSnappedLines,
  invoiceTotals,
  lineAmounts,
  lineDescription,
  marginTone,
  monthlyPayment,
  optionMixLabel,
  optionTotals,
  partLaborHours,
  repairPartsAmounts,
  repairVsReplaceAdvice,
  roundMoney,
  roundPercent1,
  snappedLinesFromStored,
  snapshotOption,
  type EstimateLineInput,
  type Pricebook,
} from "./pricing";
import { PROTOTYPE_PRICEBOOK as PB } from "./pricing.fixture";

const S = DEFAULT_PRICING_SETTINGS;

function svc(serviceId: string, qty = 1): EstimateLineInput {
  return { kind: "service", serviceId: serviceId, qty: qty };
}
function repair(modelId: string, parts: Record<string, number>): EstimateLineInput {
  return { kind: "assembly", modelId: modelId, mode: "repair", parts: parts };
}
function replace(modelId: string, parts?: Record<string, number>): EstimateLineInput {
  return { kind: "assembly", modelId: modelId, mode: "full", parts: parts || {} };
}

// EST-3101 "AC not cooling" from the prototype seed (145 / 52 / 7%).
const EST3101_REPAIR = [svc("S-DIAG"), repair("EQ-AC36", { "P-CAP-455": 1, "P-CON-30": 1, "P-CFM-14": 1, "P-R410": 2 })];
const EST3101_MAJOR = [
  svc("S-DIAG"),
  repair("EQ-AC36", { "P-CMP-3T": 1, "P-CAP-455": 1, "P-CON-30": 1, "P-CFM-14": 1, "P-FD-3T": 1, "P-R410": 8 }),
];
const EST3101_REPLACE = [replace("EQ-AC36"), svc("S-PERMIT"), svc("S-HAUL")];

test("prototype defaults are 145 / 52 / 7% / 50% / 9.99% / 60", function () {
  assert.deepEqual(S, { laborRate: 145, laborCost: 52, taxRate: 0.07, targetMargin: 0.5, financeApr: 0.0999, financeTermMonths: 60 });
});

test("EST-3101 Repair = $1,323.55 (spec pin)", function () {
  const t = optionTotals(EST3101_REPAIR, 0, PB, S);
  assert.equal(t.subtotal, 1266.5);
  assert.equal(t.discount, 0);
  assert.equal(t.tax, 57.05);
  assert.equal(t.total, 1323.55);
  assert.equal(t.cost, 342);
  assert.equal(t.hours, 3.5);
  assert.equal(Math.round(t.margin * 10000) / 10000, 0.73);
});

test("EST-3101 Major repair = $4,291.40 (spec pin)", function () {
  const t = optionTotals(EST3101_MAJOR, 0, PB, S);
  assert.equal(t.subtotal, 4085.25);
  assert.equal(t.tax, 206.15);
  assert.equal(t.total, 4291.4);
  assert.equal(t.cost, 1353);
  assert.equal(t.hours, 8.25);
});

test("EST-3101 Replace (5% off) = $6,852.35 (spec pin)", function () {
  const t = optionTotals(EST3101_REPLACE, 5, PB, S);
  assert.equal(t.subtotal, 6835);
  assert.equal(t.discount, 341.75);
  assert.equal(t.net, 6493.25);
  assert.equal(t.tax, 359.1);
  assert.equal(t.total, 6852.35);
  assert.equal(t.profit, 6493.25 - 2717);
});

test("EST-3102 Repair (10% off) foots to the cent", function () {
  const t = optionTotals([svc("S-DIAG"), repair("EQ-WH50", { "P-TPILE": 1, "P-ANODE": 1 })], 10, PB, S);
  assert.equal(t.subtotal, 575.25);
  assert.equal(t.discount, 57.53);
  assert.equal(t.net, 517.72);
  assert.equal(t.tax, 19.22);
  assert.equal(t.total, 536.94);
  assert.equal(roundMoney(t.net + t.tax), t.total);
  assert.equal(roundMoney(t.subtotal - t.discount), t.net);
});

test("EST-3103 Replace both (8% off, haul-away x2)", function () {
  const t = optionTotals([replace("EQ-FN80"), replace("EQ-FN80"), svc("S-PERMIT"), svc("S-HAUL", 2)], 8, PB, S);
  assert.equal(t.subtotal, 8830);
  assert.equal(t.discount, 706.4);
  assert.equal(t.tax, 412.16);
  assert.equal(t.total, 8535.76);
  assert.equal(t.hours, 15);
});

test("refrigerant sold by the lb: labor is flat per line, not x qty", function () {
  const r410 = PB.parts["P-R410"];
  assert.equal(r410.unit, "lb");
  assert.equal(partLaborHours(r410, 8), 0.5);
  assert.equal(partLaborHours(r410, 2), 0.5);
  assert.equal(partLaborHours(r410, 0), 0);
  const cap = PB.parts["P-CAP-455"];
  assert.equal(partLaborHours(cap, 2), 1);
  const a = lineAmounts({ kind: "part", partId: "P-R410", qty: 8 }, PB, S);
  assert.equal(a.price, 8 * 95 + 0.5 * 145);
  assert.equal(a.materials, 760);
  assert.equal(a.cost, 8 * 18 + 0.5 * 52);
});

test("service line: cost includes labor at burdened rate, no taxable materials", function () {
  const a = lineAmounts(svc("S-HAUL", 2), PB, S);
  assert.deepEqual(a, { price: 250, cost: 30 * 2 + 0.5 * 2 * 52, materials: 0, hours: 1 });
  assert.equal(lineAmounts({ kind: "service", serviceId: "S-DIAG", qty: null }, PB, S).price, 89);
});

test("full assembly = model price + install labor; repair ignores unknown / zero-qty parts", function () {
  assert.deepEqual(assemblyFullAmounts(PB.models["EQ-AC36"], S), { price: 6560, cost: 2150 + 8 * 52, materials: 5400, hours: 8 });
  const r = repairPartsAmounts({ "P-CAP-455": 1, "P-NOPE": 3, "P-CON-30": 0 }, PB, S);
  assert.equal(r.count, 1);
  assert.equal(r.price, 165 + 0.5 * 145);
});

test("missing pricebook items price as 0 and say so", function () {
  assert.equal(lineAmounts({ kind: "part", partId: "gone", qty: 1 }, PB, S).missing, true);
  assert.equal(lineAmounts({ kind: "service", serviceId: "gone" }, PB, S).missing, true);
  assert.equal(lineAmounts(replace("gone"), PB, S).missing, true);
  assert.equal(optionTotals([{ kind: "part", partId: "gone", qty: 1 }], 0, PB, S).total, 0);
});

test("discount is clamped to 0..50", function () {
  assert.equal(clampDiscountPct(-5), 0);
  assert.equal(clampDiscountPct(75), 50);
  assert.equal(clampDiscountPct("12.5"), 12.5);
  assert.equal(clampDiscountPct("x"), 0);
  assert.equal(optionTotals(EST3101_REPLACE, 90, PB, S).discount, roundMoney(6835 * 0.5));
});

test("margin is 0 when net is 0, tone uses target and target − 10 pts", function () {
  assert.equal(optionTotals([], 0, PB, S).margin, 0);
  assert.equal(marginTone(0.5, 0.5), "good");
  assert.equal(marginTone(0.41, 0.5), "warn");
  assert.equal(marginTone(0.39, 0.5), "bad");
});

test("financing example: 9.99% APR, 60 months; 0% APR divides; bad input is 0", function () {
  assert.equal(monthlyPayment(6852.35, 0.0999, 60), 145.56);
  assert.equal(monthlyPayment(1200, 0, 12), 100);
  assert.equal(monthlyPayment(1200, 0.1, 0), 0);
  assert.equal(monthlyPayment(0, 0.1, 60), 0);
});

test("line descriptions match the prototype copy", function () {
  assert.deepEqual(lineDescription(EST3101_REPAIR[1], PB), {
    title: "Repair: ThermaCore 3-ton 16 SEER2 condenser",
    detail: [
      "Dual run capacitor, 45/5 MFD 440V",
      "Contactor, 2-pole 30A 24V coil",
      "Condenser fan motor, 1/4 HP 825 RPM",
      "R-410A refrigerant (2 lb)",
    ],
  });
  assert.deepEqual(lineDescription(EST3101_REPLACE[0], PB), {
    title: "Replace: ThermaCore 3-ton 16 SEER2 condenser",
    detail: ["New equipment, installation and start-up", "Warranty: 10-yr parts, 2-yr labor"],
  });
  assert.deepEqual(lineDescription(repair("EQ-AC36", {}), PB).detail, ["No components selected"]);
  assert.equal(lineDescription(svc("S-HAUL", 2), PB).title, "Remove and dispose of old equipment x2");
  assert.equal(lineDescription({ kind: "part", partId: "P-CAP-455", qty: 3 }, PB).title, "Dual run capacitor, 45/5 MFD 440V x3");
});

test("repair vs replace advice: ratio ≥ 50% or age × repair > $5,000 leans replace", function () {
  assert.equal(repairVsReplaceAdvice({ repairPrice: 0, replacePrice: 6560, currentYear: 2026 }), null);
  const cheap = repairVsReplaceAdvice({ repairPrice: 1177.5, replacePrice: 6560, installYear: 2019, currentYear: 2026 });
  assert.ok(cheap);
  assert.equal(cheap!.ageYears, 7);
  assert.equal(cheap!.ageTimesRepair, 8242.5);
  assert.equal(cheap!.overRuleOfThumb, true);
  assert.equal(cheap!.leansReplace, true);
  const young = repairVsReplaceAdvice({ repairPrice: 400, replacePrice: 6560, installYear: 2024, currentYear: 2026 });
  assert.equal(young!.leansReplace, false);
  const big = repairVsReplaceAdvice({ repairPrice: 3500, replacePrice: 6560, installYear: null, currentYear: 2026 });
  assert.equal(big!.ageYears, null);
  assert.equal(big!.ageTimesRepair, null);
  assert.equal(big!.leansReplace, true);
});

test("invoice from the sold Replace option matches the estimate total, with a Discount line", function () {
  const inv = invoiceFromOption(EST3101_REPLACE, 5, PB, S);
  assert.deepEqual(
    inv.lines.map(function (l) {
      return [l.description, l.amount, l.taxable];
    }),
    [
      ["Replace: ThermaCore 3-ton 16 SEER2 condenser", 6560, 5400],
      ["Permit and inspection", 150, 0],
      ["Remove and dispose of old equipment", 125, 0],
      ["Discount (5%)", -341.75, -270],
    ]
  );
  assert.equal(inv.subtotal, 6493.25);
  assert.equal(inv.taxable, 5130);
  assert.equal(inv.tax, 359.1);
  assert.equal(inv.total, 6852.35);
});

test("invoice repair line lists components after a colon", function () {
  const inv = invoiceFromOption(EST3101_REPAIR, 0, PB, S);
  assert.equal(inv.lines.length, 2);
  assert.equal(
    inv.lines[1].description,
    "Repair: ThermaCore 3-ton 16 SEER2 condenser: Dual run capacitor, 45/5 MFD 440V, Contactor, 2-pole 30A 24V coil, Condenser fan motor, 1/4 HP 825 RPM, R-410A refrigerant (2 lb)"
  );
  assert.equal(inv.total, 1323.55);
});

test("snapshot locks prices: later pricebook edits do not change a snapped option", function () {
  const snap = snapshotOption(EST3101_REPLACE, 5, PB, S);
  assert.equal(snap.option.snapTotal, 6852.35);
  assert.equal(snap.lines.length, 3);
  assert.equal(snap.lines[0].snapPrice, 6560);
  // Raise the condenser price after presenting.
  const edited: Pricebook = JSON.parse(JSON.stringify(PB));
  edited.models["EQ-AC36"].price = 9999;
  assert.notEqual(optionTotals(EST3101_REPLACE, 5, edited, S).total, 6852.35);
  // Invoice from the stored snapshot still bills the presented price.
  const stored = snap.lines.map(function (l, i) {
    const line = EST3101_REPLACE[i];
    return { kind: line.kind, mode: line.kind === "assembly" ? line.mode : null, ...l };
  });
  const inv = invoiceFromSnappedLines(snappedLinesFromStored(stored), 5, S.taxRate);
  assert.equal(inv.total, 6852.35);
});

test("invoiceTotals sums manual lines; mix label counts line kinds", function () {
  assert.deepEqual(invoiceTotals([{ amount: 100, taxable: 60 }, { amount: 0.1, taxable: 0 }], 0.07), {
    subtotal: 100.1,
    taxable: 60,
    taxRate: 0.07,
    tax: 4.2,
    total: 104.3,
  });
  assert.equal(optionMixLabel(EST3101_REPLACE), "1 replacement + 2 other");
  assert.equal(optionMixLabel([repair("EQ-FN80", {}), repair("EQ-FN80", {})]), "2 repairs");
  assert.equal(optionMixLabel([]), "Empty");
});

test("roundMoney avoids float drift and rounds half away from zero", function () {
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(roundMoney(-1.005), -1.01);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(NaN), 0);
});

test("roundPercent1 rounds a 0–100 percent to 1 decimal", function () {
  assert.equal(roundPercent1((1 / 3) * 100), 33.3);
  assert.equal(roundPercent1(33.35), 33.4);
  assert.equal(roundPercent1(0), 0);
});

test("pricing.ts stays pure: no DB, React, env, Date.now or hard-coded year", async function () {
  const { readFileSync } = await import("node:fs");
  const { join, dirname } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "pricing.ts"), "utf8");
  assert.doesNotMatch(src, /from "react"|getSql|neon\(|process\.env|Date\.now|new Date\(|2026/);
});
