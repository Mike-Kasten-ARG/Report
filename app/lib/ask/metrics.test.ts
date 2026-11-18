import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { suggestAskTools } from "../askEval";
import { applyAskSalesFinalAnswer, renderAskSalesTable, shapeAskSalesBook } from "./salesAnswer";
import {
  ASK_AR_VS_AP_QUESTION,
  ASK_FILL_BACKORDER_QUESTION,
  ASK_OPEN_PO_LATE_INBOUND_QUESTION,
  ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
  ASK_YTD_SALES_AND_INVENTORY_QUESTION,
  isAskMultiMetricQuestion,
  pickAskRequestedMetricSources,
  pickAskRequestedMetricSteps,
  renderAskRequestedMetrics,
  requestedAskMetricIds,
  toolsForRequestedAskMetrics,
} from "./metrics";

const BOOK = shapeAskSalesBook({
  rows: [
    { salesman: "Tina White", slsmanCodes: ["14"], amount: 15000000 },
    { salesman: "Mark Fields", slsmanCodes: ["32"], amount: 14051422.8 },
  ],
  total: 29051422.8,
  periodLabel: "YTD",
  periodKey: "ytd",
  startDate: "2026-01-01",
  endDate: "2026-11-10",
});

const AR_PAYLOAD = {
  ar: {
    kpis: { balance: 1000000, overdueAmt: 708300, overduePct: 70.83, invoices: 40, overdueInvoices: 20 },
  },
  ap: {
    kpis: { balance: 500000, overdueAmt: 100000, overduePct: 20 },
  },
};

const INVENTORY_PAYLOAD = {
  asOf: "Nov 10, 2026",
  kpis: { totalValue: 4123456.78, productCount: 88, totalOnHand: 1200 },
};

const OPEN_PO_PAYLOAD = {
  kpis: { openPoValue: 250000.5, openPoCount: 18, orderedValueYtd: 900000, overdueOpenPos: 4 },
};

const LATE_INBOUND_PAYLOAD = {
  totals: { matching: 4, loaded: 4, openValue: 80000.25, poCount: 4 },
  rows: [{ poNum: "PO-9", vendor: "Acme", openValue: 20000 }],
};

const OPS_PAYLOAD = { kpis: { fillRate: 0.562, backorderRate: 0.019 } };
const BACKORDER_PAYLOAD = { totals: { openAmt: 125000, lines: 14, orderAge: 18.2 } };

function ids(question: string) {
  return requestedAskMetricIds(question).join(",");
}

function tools(question: string) {
  return suggestAskTools(question);
}

test("catalog treats a single YTD sales question as one metric", function () {
  assert.equal(isAskMultiMetricQuestion("YTD sales"), false);
  assert.equal(isAskMultiMetricQuestion("What is YTD merchandise sales?"), false);
  assert.deepEqual(requestedAskMetricIds("YTD sales"), ["sales_book"]);
  assert.equal(tools("YTD sales").indexOf("get_sales") >= 0, true);
});

test("issue 523 question is a multi-metric sales + AR overdue case", function () {
  assert.equal(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION, "What is YTD merchandise sales, and what percent of open AR is overdue?");
  assert.equal(isAskMultiMetricQuestion(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION), true);
  assert.equal(ids(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION), "sales_book,ar_overdue");
  const routed = tools(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION);
  assert.equal(routed.indexOf("get_sales") >= 0, true, routed.join(","));
  assert.equal(routed.indexOf("get_ar_ap_summary") >= 0, true, routed.join(","));
  assert.deepEqual(toolsForRequestedAskMetrics(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION), ["get_sales", "get_ar_ap_summary"]);
});

test("YTD sales + inventory value keeps both tools and both figures", function () {
  assert.equal(isAskMultiMetricQuestion(ASK_YTD_SALES_AND_INVENTORY_QUESTION), true);
  assert.equal(ids(ASK_YTD_SALES_AND_INVENTORY_QUESTION), "sales_book,inventory_value");
  const routed = tools(ASK_YTD_SALES_AND_INVENTORY_QUESTION);
  assert.equal(routed.indexOf("get_sales") >= 0, true, routed.join(","));
  assert.equal(routed.indexOf("get_inventory_overview") >= 0, true, routed.join(","));

  const table = renderAskSalesTable(BOOK);
  const after = applyAskSalesFinalAnswer(
    ASK_YTD_SALES_AND_INVENTORY_QUESTION,
    table,
    BOOK,
    [BOOK, INVENTORY_PAYLOAD]
  );
  assert.match(after, /YTD sales is \$29,051,422\.80/);
  assert.match(after, /from Sales by salesman/);
  assert.match(after, /Inventory value is \$4,123,456\.78/);
  assert.match(after, /from Inventory Overview/);
  assert.doesNotMatch(after, /By salesman:/);
  assert.doesNotMatch(after, /Tina White/);
});

test("AR overdue % vs AP overdue states both sides from the same tool", function () {
  assert.equal(isAskMultiMetricQuestion(ASK_AR_VS_AP_QUESTION), true);
  assert.equal(ids(ASK_AR_VS_AP_QUESTION), "ar_overdue,ap_overdue");
  assert.deepEqual(tools(ASK_AR_VS_AP_QUESTION), ["get_ar_ap_summary"]);

  const after = applyAskSalesFinalAnswer(ASK_AR_VS_AP_QUESTION, "drop me", null, [AR_PAYLOAD]);
  assert.match(after, /70\.83% of open AR is overdue/);
  assert.match(after, /from AR Open/);
  assert.match(after, /20\.00% of open AP is overdue/);
  assert.match(after, /from AP Open/);
  const sources = pickAskRequestedMetricSources(ASK_AR_VS_AP_QUESTION, [
    { label: "AR Open", href: "/ar-ap-dash/open", metric: "open AR / overdue" },
    { label: "AP Open", href: "/ar-ap-dash/ap-open", metric: "open AP / overdue" },
    { label: "Sales by salesman", href: "/invoice-dash/overview" },
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].label, "AR Open");
  assert.equal(sources[1].label, "AP Open");
});

test("open PO + late inbound keeps both purchasing tools and both figures", function () {
  assert.equal(isAskMultiMetricQuestion(ASK_OPEN_PO_LATE_INBOUND_QUESTION), true);
  assert.equal(ids(ASK_OPEN_PO_LATE_INBOUND_QUESTION), "open_po,late_inbound");
  const routed = tools(ASK_OPEN_PO_LATE_INBOUND_QUESTION);
  assert.equal(routed.indexOf("get_purchasing_overview") >= 0, true, routed.join(","));
  assert.equal(routed.indexOf("get_purchasing_late_inbound") >= 0, true, routed.join(","));

  const after = applyAskSalesFinalAnswer(
    ASK_OPEN_PO_LATE_INBOUND_QUESTION,
    "I do not have a complete answer from the dashboards.",
    null,
    [OPEN_PO_PAYLOAD, LATE_INBOUND_PAYLOAD]
  );
  assert.match(after, /Open PO value is \$250,000\.50/);
  assert.match(after, /from Purchasing Overview/);
  assert.match(after, /Late inbound is \$80,000\.25/);
  assert.match(after, /from Late inbound/);
  assert.doesNotMatch(after, /I do not have a complete answer/);
});

test("fill rate + backorder composes through the catalog", function () {
  assert.equal(isAskMultiMetricQuestion(ASK_FILL_BACKORDER_QUESTION), true);
  assert.equal(ids(ASK_FILL_BACKORDER_QUESTION), "fill_rate,backorders");
  const routed = tools(ASK_FILL_BACKORDER_QUESTION);
  assert.equal(routed.indexOf("get_operations_overview") >= 0, true, routed.join(","));
  assert.equal(routed.indexOf("get_ops_backorders") >= 0, true, routed.join(","));

  const after = applyAskSalesFinalAnswer(
    ASK_FILL_BACKORDER_QUESTION,
    "I do not have a complete answer from the dashboards.",
    BOOK,
    [OPS_PAYLOAD, BACKORDER_PAYLOAD]
  );
  assert.match(after, /Fill rate is 56\.2%/);
  assert.match(after, /from Operations Overview/);
  assert.match(after, /Backorder rate is 1\.9%/);
  assert.match(after, /\$125K/);
  assert.match(after, /from Backorders/);
  assert.doesNotMatch(after, /By salesman:/);
  assert.doesNotMatch(after, /I do not have a complete answer/);
});

test("single YTD sales still uses the salesman table", function () {
  const table = renderAskSalesTable(BOOK);
  const only = applyAskSalesFinalAnswer("YTD sales", "ignore me $9,999,999.00", BOOK, [BOOK, AR_PAYLOAD]);
  assert.equal(only, table);
  assert.match(only, /By salesman:/);
  assert.doesNotMatch(only, /70\.83%/);
});

test("composer names a missing requested figure instead of dropping it", function () {
  const after = applyAskSalesFinalAnswer(
    ASK_YTD_SALES_AND_INVENTORY_QUESTION,
    renderAskSalesTable(BOOK),
    BOOK,
    [BOOK]
  );
  assert.match(after, /YTD sales is \$29,051,422\.80/);
  assert.match(after, /Inventory value was not returned from Inventory Overview/);
  assert.doesNotMatch(after, /By salesman:/);

  const arMissing = renderAskRequestedMetrics(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION, BOOK, [BOOK]);
  assert.match(arMissing, /YTD merchandise sales is \$29,051,422\.80/);
  assert.match(arMissing, /Percent of open AR overdue was not returned from AR Open/);
});

test("multi-metric source chips attach to requested figures only", function () {
  const sources = pickAskRequestedMetricSources(ASK_YTD_SALES_AND_INVENTORY_QUESTION, [
    { label: "Sales by salesman", href: "/invoice-dash/overview?from=2026-01-01", metric: "sales $ / invoices" },
    { label: "Inventory Overview", href: "/inventory-dash/overview", metric: "as-of inventory value" },
    { label: "Inventory Shorts", href: "/inventory-dash/shorts", metric: "short $ / at-risk SKUs" },
    { label: "AR Open", href: "/ar-ap-dash/open" },
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].label, "Sales by salesman");
  assert.equal(sources[1].label, "Inventory Overview");
  const steps = pickAskRequestedMetricSteps(ASK_OPEN_PO_LATE_INBOUND_QUESTION, [
    { label: "Open Purchasing Overview", href: "/purchasing-dash/overview" },
    { label: "Late inbound", href: "/purchasing-dash/late-inbound" },
    { label: "Open POs", href: "/purchasing-dash/open-pos" },
  ]);
  assert.equal(steps.length, 2);
  assert.match(steps[0].href || "", /\/purchasing-dash\/overview/);
  assert.match(steps[1].href || "", /\/purchasing-dash\/late-inbound/);
});

test("run.ts and salesAnswer use the catalog, not a one-sentence detector", function () {
  const run = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  const sales = readFileSync(new URL("./salesAnswer.ts", import.meta.url), "utf8");
  assert.match(run, /toolsForRequestedAskMetrics/);
  assert.match(run, /pickAskRequestedMetricSources/);
  assert.match(run, /isAskMultiMetricQuestion/);
  assert.doesNotMatch(run, /isAskYtdSalesAndArOverdueQuestion/);
  assert.match(sales, /isAskMultiMetricQuestion\(question\)/);
  assert.match(sales, /renderAskRequestedMetrics/);
  assert.doesNotMatch(sales, /isAskYtdSalesAndArOverdueQuestion/);
});
