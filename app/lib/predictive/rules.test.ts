import test from "node:test";
import assert from "node:assert/strict";
import {
  accountHoldScore,
  buyGapThreshold,
  churnScore,
  collectionsAcceleration,
  confidenceBand,
  contactGapScore,
  coverWeeksFromLead,
  hasLocationSplit,
  isBuyGap,
  isLocationImbalance,
  isOpenCrmQuoteStatus,
  pipelineSlipScore,
  predictionSentence,
  prospectStallScore,
  classifyQuoteExpiry,
  quoteExpiryScore,
  shortVsCover,
  supplierRiskScore,
  typicalGapDays,
} from "./rules";
import { makePrediction } from "./format";
import { applyPredictionsToBrief } from "./brief";
import { CRM_PREDICTORS, PREDICTORS } from "./types";

test("ten locked BI predictors are registered", function () {
  assert.equal(PREDICTORS.length, 10);
  const ids = PREDICTORS.map(function (row) {
    return row.id;
  });
  assert.deepEqual(ids, [
    "stockout",
    "slow_mover",
    "overstock",
    "location_imbalance",
    "churn",
    "buy_gap",
    "margin_erosion",
    "late_po",
    "supplier_reliability",
    "collections",
  ]);
});

test("five CRM predictors stay off the BI list", function () {
  assert.equal(CRM_PREDICTORS.length, 5);
  const ids = CRM_PREDICTORS.map(function (row) {
    return row.id;
  });
  assert.deepEqual(ids, [
    "crm_pipeline_slip",
    "crm_quote_expiry",
    "crm_account_hold",
    "crm_prospect_stall",
    "crm_contact_gap",
  ]);
  for (let i = 0; i < ids.length; i++) {
    assert.equal(
      PREDICTORS.some(function (row) {
        return row.id === ids[i];
      }),
      false
    );
  }
});

test("confidence bands", function () {
  assert.equal(confidenceBand(90), "High");
  assert.equal(confidenceBand(75), "High");
  assert.equal(confidenceBand(74), "Med");
  assert.equal(confidenceBand(50), "Med");
  assert.equal(confidenceBand(49), "Low");
});

test("lead time cover uses vendor days and falls back to 4 weeks", function () {
  assert.equal(coverWeeksFromLead(null, 4), 4);
  assert.equal(coverWeeksFromLead(0, 4), 4);
  assert.equal(coverWeeksFromLead(7, 4), 4);
  assert.equal(coverWeeksFromLead(42, 4), 6);
});

test("stockout short vs cover is grounded in OH + inbound + velocity", function () {
  assert.equal(shortVsCover(10, 2, 4, 4), 4);
  assert.equal(shortVsCover(20, 0, 4, 4), 0);
});

test("location split and imbalance skip single-warehouse stock", function () {
  assert.equal(hasLocationSplit(["01"]), false);
  assert.equal(hasLocationSplit(["01", "Unknown", "01"]), false);
  assert.equal(hasLocationSplit(["01", "02"]), true);
  assert.equal(
    isLocationImbalance({
      surplusWh: "01",
      surplusOh: 80,
      deficitWh: "02",
      deficitOh: 0,
      totalOh: 80,
    }),
    true
  );
  assert.equal(
    isLocationImbalance({
      surplusWh: "01",
      surplusOh: 40,
      deficitWh: "02",
      deficitOh: 35,
      totalOh: 75,
    }),
    false
  );
});

test("churn score needs a meaningful baseline and a recent drop", function () {
  assert.equal(
    churnScore({ daysSinceLast: 20, prior90Sales: 8000, last90Sales: 8000, ytd: 9000, lytd: 9000 }),
    0
  );
  assert.equal(
    churnScore({ daysSinceLast: 100, prior90Sales: 0, last90Sales: 0, ytd: 0, lytd: 0 }),
    0
  );
  const quiet = churnScore({
    daysSinceLast: 100,
    prior90Sales: 8000,
    last90Sales: 0,
    ytd: 0,
    lytd: 9000,
  });
  assert.ok(quiet >= 75);
});

test("buy-gap uses cadence and still-buying-elsewhere", function () {
  const typical = typicalGapDays("2026-01-01", "2026-03-01", 5);
  assert.ok(typical > 10 && typical < 20);
  const threshold = buyGapThreshold(typical);
  assert.ok(threshold >= 45 && threshold <= 120);
  assert.equal(
    isBuyGap({
      invoices: 5,
      daysSinceLine: threshold + 1,
      typicalGapDays: typical,
      daysSinceAny: 7,
      lineSales: 4000,
    }),
    true
  );
  assert.equal(
    isBuyGap({
      invoices: 2,
      daysSinceLine: 90,
      typicalGapDays: 20,
      daysSinceAny: 7,
      lineSales: 4000,
    }),
    false
  );
});

test("collections acceleration is new invoices plus aged balances", function () {
  assert.equal(
    collectionsAcceleration({ openAr: 10000, overdue: 1000, currentAge: 2000, aged61: 1000, aged91: 0 }),
    0
  );
  const slipping = collectionsAcceleration({
    openAr: 20000,
    overdue: 8000,
    currentAge: 4000,
    aged61: 10000,
    aged91: 6000,
  });
  assert.ok(slipping >= 50);
});

test("supplier reliability combines on-time and fill", function () {
  const ok = supplierRiskScore({
    openCount: 10,
    overdueOpens: 0,
    pctComplete: 0.98,
    fillPct: 0.97,
    onTimePct: 0.95,
  });
  assert.equal(ok.score, 0);
  const bad = supplierRiskScore({
    openCount: 10,
    overdueOpens: 5,
    pctComplete: 0.7,
    fillPct: 0.72,
    onTimePct: 0.6,
  });
  assert.ok(bad.score >= 75);
});

test("supplier reliability does not treat overdue as on-time when this tenant has no receipt rows", function () {
  const proxy = supplierRiskScore({
    openCount: 10,
    overdueOpens: 0,
    pctComplete: 0.98,
    fillPct: 0.97,
    onTimePct: null,
  });
  assert.equal(proxy.onTime, 1);
  const noProxy = supplierRiskScore({
    openCount: 10,
    overdueOpens: 0,
    pctComplete: 0.98,
    fillPct: 0.97,
    onTimePct: null,
    allowReceiptOnTimeProxy: false,
  });
  assert.equal(noProxy.onTime, null);
});

test("supplier reliability does not invent medium confidence on empty books", function () {
  const empty = supplierRiskScore({
    openCount: 0,
    overdueOpens: 0,
    pctComplete: 0,
    fillPct: null,
    onTimePct: null,
    completedCount: 0,
    lineCount: 0,
  });
  assert.equal(empty.insufficient, true);
  assert.equal(empty.score, 0);
  assert.ok(empty.sampleActual < empty.sampleRequired);
});

test("prediction contract is labeled and includes confidence, drivers, action", function () {
  const row = makePrediction({
    type: "stockout",
    typeLabel: "Stockout / reorder risk",
    subjectKey: "ABC",
    title: "Forecast stockout risk · ABC",
    forecast: "ABC is likely to stock out if velocity holds.",
    confidencePct: 82,
    drivers: ["12-week avg 4/wk", "OH 6"],
    action: "Cover Inventory Shorts.",
    href: "/inventory-dash/shorts",
  });
  assert.equal(row.kind, "prediction");
  assert.match(row.forecast, /^Prediction:/);
  assert.equal(row.confidence, "High");
  assert.equal(row.drivers.length, 2);
  assert.ok(row.action);
  assert.ok(row.href);
  assert.equal(row.method, "rules");
  assert.equal(row.insufficientData, false);
  assert.ok(row.confidenceReason);
  assert.equal(row.confidenceReason.indexOf("%") < 0, true);
  assert.match(row.confidenceReason, /not a statistical probability/);
  assert.ok(row.calculatedAt);
  assert.ok(row.dataUsed.length);
});

test("CRM pipeline slip needs an open stage and aging or overdue close", function () {
  assert.equal(
    pipelineSlipScore({
      stage: "Won",
      daysToClose: -10,
      ageDays: 40,
      amount: 9000,
      probability: 80,
      quoteCount: 1,
    }),
    0
  );
  const overdue = pipelineSlipScore({
    stage: "Quote",
    daysToClose: -12,
    ageDays: 40,
    amount: 9000,
    probability: 20,
    quoteCount: 0,
  });
  assert.ok(overdue >= 70);
  const datedLead = pipelineSlipScore({
    stage: "Lead",
    daysToClose: 5,
    ageDays: 10,
    amount: 4000,
    probability: null,
    quoteCount: 0,
  });
  assert.ok(datedLead >= 50);
});

test("CRM quote expiry skips closed quotes and scores near dates", function () {
  assert.equal(isOpenCrmQuoteStatus("Closed Won"), false);
  assert.equal(isOpenCrmQuoteStatus("Open"), true);
  assert.equal(quoteExpiryScore({ daysToExpiry: 3, status: "lost" }), 0);
  assert.equal(classifyQuoteExpiry(-659), "expired");
  assert.equal(classifyQuoteExpiry(0), "future_risk");
  assert.equal(quoteExpiryScore({ daysToExpiry: -2, status: "Open" }), 0);
  assert.equal(quoteExpiryScore({ daysToExpiry: -659, status: "Open" }), 0);
  assert.ok(quoteExpiryScore({ daysToExpiry: 0, status: "Open" }) >= 50);
  assert.ok(quoteExpiryScore({ daysToExpiry: 10, status: "sent" }) >= 50);
  assert.equal(quoteExpiryScore({ daysToExpiry: 40, status: "Open" }), 0);
});

test("CRM account / prospect / contact scores stay pipeline-scoped", function () {
  assert.equal(accountHoldScore({ creditHold: false, openOppCount: 2, openOppAmount: 20000 }), 0);
  assert.ok(accountHoldScore({ creditHold: true, openOppCount: 2, openOppAmount: 20000 }) >= 70);
  assert.equal(
    prospectStallScore({
      status: "converted",
      ageDays: 90,
      hasEmail: false,
      hasPhone: false,
      hasOpportunity: false,
    }),
    0
  );
  assert.ok(
    prospectStallScore({
      status: "open",
      ageDays: 50,
      hasEmail: false,
      hasPhone: false,
      hasOpportunity: false,
    }) >= 50
  );
  assert.equal(
    contactGapScore({ openOpp: false, hasContactId: false, hasEmail: false, hasPhone: false }),
    0
  );
  assert.ok(contactGapScore({ openOpp: true, hasContactId: false, hasEmail: false, hasPhone: false }) >= 60);
});

test("insufficient-data predictions never carry a medium confidence band", function () {
  const row = makePrediction({
    type: "supplier_reliability",
    typeLabel: "Supplier reliability",
    subjectKey: "empty",
    title: "Supplier reliability · insufficient data",
    forecast: "Not enough open POs or completed lines to score supplier reliability.",
    confidencePct: 62,
    drivers: ["0 open POs", "0 completed lines"],
    action: "Wait for receipts.",
    href: "/purchasing-dash/vendors",
    insufficientData: true,
    minSample: { required: 3, actual: 0, unit: "open POs or completed lines" },
  });
  assert.equal(row.insufficientData, true);
  assert.equal(row.confidence, "Low");
  assert.equal(row.confidencePct, 0);
  assert.equal(row.method, "rules");
  assert.match(row.confidenceReason, /Insufficient data/);
});

test("forecast sentences scrub raw JS Date dumps", function () {
  const dumped = "Tue Mar 04 2025 00:00:00 GMT+0000 (Coordinated Universal Time)";
  const row = makePrediction({
    type: "late_po",
    typeLabel: "Late PO / inbound risk",
    subjectKey: "PO-1",
    title: "Forecast late inbound · PO-1 " + dumped,
    forecast: "PO-1 is forecast to slip past " + dumped + ".",
    confidencePct: 70,
    drivers: ["Due " + dumped],
    action: "Open this late PO.",
    href: "/purchasing-dash/late-inbound",
  });
  assert.equal(row.title.indexOf("GMT"), -1);
  assert.equal(row.forecast.indexOf("GMT"), -1);
  assert.equal(row.drivers[0].indexOf("GMT"), -1);
  assert.match(row.forecast, /Mar 4, 2025/);
  assert.equal(row.drivers[0], "Due Mar 4, 2025");
});

test("forecast sentences stay labeled", function () {
  assert.equal(predictionSentence("risk ahead"), "Prediction: risk ahead");
  assert.equal(predictionSentence("Forecast: already labeled"), "Forecast: already labeled");
});

test("morning brief merge labels the forecast driver", function () {
  const brief = applyPredictionsToBrief(
    {
      health: "Mixed",
      headline: "Mixed. Sales grade B.",
      drivers: ["YTD behind last year"],
      actions: [{ label: "Open Invoice Overview", href: "/invoice-dash/overview" }],
      text: "Mixed.",
    },
    [
      makePrediction({
        type: "churn",
        typeLabel: "Churn / at-risk customers",
        subjectKey: "100",
        title: "Forecast churn risk · Acme",
        forecast: "Acme looks at risk of going quiet.",
        confidencePct: 80,
        drivers: ["Last invoice 70 days ago"],
        action: "Call the account.",
        href: "/mikes-360/customer?customer=100",
      }),
    ]
  );
  assert.ok(brief.drivers.some(function (row) {
    return /forecast/i.test(row);
  }));
  assert.ok(brief.actions.some(function (row) {
    return /forecast/i.test(row.label);
  }));
});
