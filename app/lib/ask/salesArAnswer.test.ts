import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { suggestAskTools } from "../askEval";
import { isAskSalesBookQuestion } from "./period";
import { applyAskSalesFinalAnswer, renderAskSalesTable, shapeAskSalesBook } from "./salesAnswer";
import {
  ASK_AR_OPEN_SOURCE_LABEL,
  ASK_AR_OVERDUE_SOURCE_METRIC,
  ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
  ASK_YTD_SALES_SOURCE_LABEL,
  ASK_YTD_SALES_SOURCE_METRIC,
  isAskYtdSalesAndArOverdueQuestion,
  pickAskYtdSalesAndArOverdueSources,
  pickAskYtdSalesAndArOverdueSteps,
  renderAskYtdSalesAndArOverdue,
} from "./salesArAnswer";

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
    kpis: {
      balance: 1000000,
      overdueAmt: 708300,
      overduePct: 70.83,
      invoices: 40,
      overdueInvoices: 20,
    },
  },
  ap: {
    kpis: {
      balance: 500000,
      overdueAmt: 100000,
      overduePct: 20,
    },
  },
};

const SOURCES = [
  { label: ASK_YTD_SALES_SOURCE_LABEL, href: "/invoice-dash/overview?from=2026-01-01&to=2026-11-10", metric: "sales $ / invoices" },
  { label: ASK_AR_OPEN_SOURCE_LABEL, href: "/ar-ap-dash/open", metric: "open AR / overdue" },
  { label: "AP Open", href: "/ar-ap-dash/ap-open", metric: "open AP / overdue" },
];

const STEPS = [
  { label: "Open Invoice Overview", href: "/invoice-dash/overview?from=2026-01-01&to=2026-11-10" },
  { label: "Top customers", href: "/invoice-dash/top-customers?from=2026-01-01&to=2026-11-10" },
  { label: "Work AR overdue", href: "/ar-ap-dash/open?overdue=1" },
  { label: "Review AP overdue", href: "/ar-ap-dash/ap-open?overdue=1" },
];

test("the issue 523 question is the exact two-metric regression case", function () {
  assert.equal(
    ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
    "What is YTD merchandise sales, and what percent of open AR is overdue?"
  );
  assert.equal(isAskYtdSalesAndArOverdueQuestion(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION), true);
  assert.equal(isAskSalesBookQuestion(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION), true);
  const tools = suggestAskTools(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION);
  assert.equal(tools.indexOf("get_sales") >= 0, true, tools.join(","));
  assert.equal(tools.indexOf("get_ar_ap_summary") >= 0, true, tools.join(","));
});

test("two-metric detector does not steal sales-only or AR-vs-AP questions", function () {
  assert.equal(isAskYtdSalesAndArOverdueQuestion("YTD sales"), false);
  assert.equal(isAskYtdSalesAndArOverdueQuestion("What is YTD merchandise sales?"), false);
  assert.equal(isAskYtdSalesAndArOverdueQuestion("What percent of open AR is overdue?"), false);
  assert.equal(isAskYtdSalesAndArOverdueQuestion("How much AR is overdue versus AP overdue?"), false);
  assert.equal(isAskYtdSalesAndArOverdueQuestion("What is YTD GP% on invoices?"), false);
});

test("answer states YTD sales and overdue % with the source next to each figure", function () {
  const text = renderAskYtdSalesAndArOverdue(BOOK, [BOOK, AR_PAYLOAD]);
  assert.match(text, /YTD merchandise sales is \$29,051,422\.80/);
  assert.match(text, /from Sales by salesman/);
  assert.match(text, /70\.83% of open AR is overdue from AR Open/);
  assert.doesNotMatch(text, /By salesman:/);
  assert.doesNotMatch(text, /Tina White/);
  assert.doesNotMatch(text, /20(?:\.00)?%/);
});

test("sales-answer guard no longer replaces the two-metric answer with a salesman table", function () {
  const table = renderAskSalesTable(BOOK);
  assert.match(table, /By salesman:/);
  const before = applyAskSalesFinalAnswer(
    "YTD sales",
    "ignore me $9,999,999.00",
    BOOK,
    [BOOK, AR_PAYLOAD]
  );
  assert.equal(before, table);
  assert.doesNotMatch(before, /70\.83%/);

  const after = applyAskSalesFinalAnswer(
    ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
    "YTD merchandise sales is $9,999,999.00 from Sales by salesman.",
    BOOK,
    [BOOK, AR_PAYLOAD]
  );
  assert.match(after, /\$29,051,422\.80/);
  assert.match(after, /70\.83% of open AR is overdue from AR Open/);
  assert.match(after, /from Sales by salesman/);
  assert.doesNotMatch(after, /By salesman:/);
  assert.doesNotMatch(after, /\$9,999,999\.00/);
  assert.doesNotMatch(after, /I do not have a complete answer/);
});

test("each source chip is attached to the figure it supports, never AP Open", function () {
  const sources = pickAskYtdSalesAndArOverdueSources(SOURCES);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].label, ASK_YTD_SALES_SOURCE_LABEL);
  assert.equal(sources[0].metric, ASK_YTD_SALES_SOURCE_METRIC);
  assert.equal(sources[1].label, ASK_AR_OPEN_SOURCE_LABEL);
  assert.equal(sources[1].metric, ASK_AR_OVERDUE_SOURCE_METRIC);
  const steps = pickAskYtdSalesAndArOverdueSteps(STEPS);
  assert.equal(steps.length, 2);
  assert.match(steps[0].href, /\/invoice-dash\/overview/);
  assert.match(steps[1].href, /\/ar-ap-dash\/open/);
  assert.doesNotMatch(steps.map(function (row) { return row.href; }).join(" "), /ap-open/);
});

test("run.ts forces both tools and finishAskResult pins sources to the two figures", function () {
  const src = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(src, /isAskYtdSalesAndArOverdueQuestion/);
  assert.match(src, /pickAskYtdSalesAndArOverdueSources/);
  assert.match(src, /get_ar_ap_summary/);
  const sales = readFileSync(new URL("./salesAnswer.ts", import.meta.url), "utf8");
  assert.match(sales, /isAskYtdSalesAndArOverdueQuestion\(question\)/);
  assert.match(sales, /renderAskYtdSalesAndArOverdue/);
});
