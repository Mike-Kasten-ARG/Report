import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CUSTOMER_360_HEALTH_PROMPT_RULES,
  buildCustomer360Brief,
  buildCustomer360Risks,
  customer360Prompt,
  polishCustomer360Brief,
  type Customer360Snap,
} from "./customerBrief";

function snap(partial: Partial<Customer360Snap>): Customer360Snap {
  return Object.assign(
    {
      name: "Acme Electric",
      cust: "0004113",
      score: 72,
      rank: 12,
      peers: 80,
      letter: "B",
      ytd: 120000,
      lytd: 110000,
      growthPct: 9,
      gp: 24000,
      gpPct: 20,
      invoices: 18,
      arBalance: 4000,
      arOverdue: 0,
      arOverduePct: 0,
      arInvoices: 2,
      agedAr: 0,
      openOrders: 1,
      openOrderSales: 800,
      agedOpenOrders: 0,
      quoteCount: 0,
      quoteSales: 0,
      openQuoteCount: 0,
      openQuoteSales: 0,
      quoteOpenPct: null,
      quoteExpiredPct: null,
      quoteFulfilledPct: null,
      hurt: [],
      help: [],
      hrefs: {
        scorecard: "/executive-scorecards/customer?customer=0004113",
        invoices: "/invoice-dash/drilldown?cust=0004113",
        ar: "/ar-ap-dash/open?customer=0004113",
        arOverdue: "/ar-ap-dash/open?customer=0004113&overdue=1",
        orders: "/open-order-dash/orders?customer=0004113",
        quotes: "/open-order-dash/quotes?customer=0004113",
      },
    },
    partial
  );
}

test("unscored + $0 YTD + empty exceptions is At risk, never Healthy", function () {
  const brief = buildCustomer360Brief(
    snap({
      score: null,
      rank: null,
      letter: "—",
      ytd: 0,
      lytd: 0,
      growthPct: null,
      gp: 0,
      gpPct: null,
      invoices: 0,
    })
  );
  const ids = brief.risks.map(function (row) {
    return row.id;
  });
  assert.equal(brief.health, "At risk");
  assert.notEqual(brief.health, "Healthy");
  assert.ok(ids.indexOf("ytd-zero") >= 0);
  assert.ok(ids.indexOf("unscored") >= 0);
  assert.ok(brief.headline.indexOf("At risk") === 0);
  assert.ok(/unscored/i.test(brief.headline));
  assert.ok(/\$0/.test(brief.headline + brief.drivers.join(" ")));
  assert.equal(/No single fire on the exception list/.test(brief.headline), false);
  assert.ok(brief.risks.some(function (row) {
    return /empty exception|not a healthy|Unscored is not Healthy/i.test(row.why);
  }));
});

test("unscored with billed YTD is Unscored, not Healthy or Mixed", function () {
  const brief = buildCustomer360Brief(
    snap({
      score: null,
      rank: null,
      letter: "—",
      ytd: 45000,
      lytd: 40000,
      growthPct: 12.5,
    })
  );
  assert.equal(brief.health, "Unscored");
  assert.ok(brief.risks.some(function (row) {
    return row.id === "unscored";
  }));
  assert.equal(brief.risks.some(function (row) {
    return row.id === "ytd-zero";
  }), false);
});

test("$0 YTD on a scored account is At risk, not Healthy", function () {
  const brief = buildCustomer360Brief(
    snap({
      score: 81,
      letter: "B+",
      ytd: 0,
      lytd: 22000,
      growthPct: -100,
      gp: 0,
      gpPct: null,
      invoices: 0,
    })
  );
  assert.equal(brief.health, "At risk");
  assert.ok(brief.risks.some(function (row) {
    return row.id === "ytd-zero";
  }));
});

test("scored account with sales and no fires stays Healthy", function () {
  const brief = buildCustomer360Brief(snap({}));
  assert.equal(brief.health, "Healthy");
  assert.ok(brief.headline.indexOf("Healthy") === 0);
});

test("customer 360 prompt forbids mapping unscored or empty exceptions to Healthy", function () {
  const account = snap({ score: null, letter: "—", ytd: 0, lytd: 0, growthPct: null, gp: 0, gpPct: null, invoices: 0 });
  const brief = buildCustomer360Brief(account);
  const prompt = customer360Prompt(account, brief);
  assert.ok(prompt.indexOf(CUSTOMER_360_HEALTH_PROMPT_RULES) >= 0);
  assert.ok(/Do not rewrite Unscored or At risk into Healthy/.test(prompt));
  assert.ok(prompt.indexOf("At risk") >= 0);
});

test("polish does not let a Healthy rewrite stick on an At risk brief", function () {
  const brief = buildCustomer360Brief(
    snap({ score: null, letter: "—", ytd: 0, lytd: 0, growthPct: null, gp: 0, gpPct: null, invoices: 0 })
  );
  const polished = polishCustomer360Brief(
    brief,
    "Healthy. Scorecard unscored in this filter. No single fire on the exception list."
  );
  assert.equal(polished.health, "At risk");
  assert.equal(/^\s*Healthy\b/i.test(polished.headline), false);
  assert.ok(polished.headline.indexOf("At risk") === 0);
});

test("zero-YTD risk ranks above an empty exception list", function () {
  const risks = buildCustomer360Risks(
    snap({
      score: null,
      letter: "—",
      ytd: 0,
      lytd: 15000,
      growthPct: null,
      gp: 0,
      gpPct: null,
      invoices: 0,
    })
  );
  assert.ok(risks.length >= 1);
  assert.equal(risks[0].id, "ytd-zero");
});
