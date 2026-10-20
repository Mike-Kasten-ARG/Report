import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dashHref } from "../dashHref";
import { roundMoney } from "../format/display";
import { invoiceOverviewSalesFromHeaders } from "../invoiceOverviewSales";
import type { TenantScope } from "../tenant-scope";
import { resolveAskPeriod } from "./period";
import {
  ASK_SALES_OTHER_LABEL,
  answerUsesOnlyToolMoney,
  applyAskSalesFinalAnswer,
  askSalesHrefRange,
  guardAskSalesAnswer,
  renderAskSalesTable,
  shapeAskSalesBook,
} from "./salesAnswer";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "Consolidated Paper Group" };
const BF = { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" };

const NOW = new Date("2026-10-20T16:00:00Z");

const HEADERS = [
  { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 100.01, inv_date: "2026-10-20" },
  { tenant_tag: "cpg", slsman: "32", slmn_name_full: "Mark Fields", mdse: 250.5, inv_date: "2026-10-20" },
  { tenant_tag: "cpg", slsman: "18", slmn_name_full: "Paul Raines", mdse: 40.25, inv_date: "2026-10-02" },
  { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 900.0, inv_date: "2026-01-15" },
  { tenant_tag: "bf", slsman: "18", slmn_name_full: "Paul Raines", mdse: 200.1, inv_date: "2026-10-20" },
  { tenant_tag: "bf", slsman: "18", slmn_name_full: "Paul Raines", mdse: 800.4, inv_date: "2026-02-01" },
];

function scope(mode: "single" | "combined", tags: string[], salesman?: Record<string, string[] | null>): TenantScope {
  const tenants = tags.map(function (tag) {
    return tag === "bf" ? BF : CPG;
  });
  const salesmanByTenant: Record<string, string[] | null> = {};
  for (let i = 0; i < tags.length; i++) {
    salesmanByTenant[tags[i]] = salesman && Object.prototype.hasOwnProperty.call(salesman, tags[i]) ? salesman[tags[i]] : null;
  }
  return {
    mode: mode,
    tenants: tenants,
    tenantIds: tenants.map(function (row) {
      return row.id;
    }),
    tenantTags: tags.slice(),
    salesmanByTenant: salesmanByTenant,
    demo: false,
    cacheKey: tags.join(",") + (salesman ? JSON.stringify(salesman) : ""),
    primary: tenants[0],
  };
}

function sumRows(rows: Array<{ amount?: number; total?: number }>) {
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    const amount = Number(rows[i].amount != null ? rows[i].amount : rows[i].total) || 0;
    total = roundMoney(total + amount, 2);
  }
  return total;
}

test("total equals sum of reps to the cent, with Unassigned/Other when a remainder exists", function () {
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Mark Fields", slsmanCodes: ["32"], amount: 250.5 },
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 100.01 },
    ],
    total: 400.76,
    periodLabel: "Today",
    periodKey: "today",
    startDate: "2026-10-20",
    endDate: "2026-10-20",
  });
  assert.equal(book.rows[book.rows.length - 1].salesman, ASK_SALES_OTHER_LABEL);
  assert.equal(book.total, sumRows(book.rows));
  assert.equal(book.total, 400.76);
});

test("highest/top rows are sorted descending by amount in code", function () {
  const book = shapeAskSalesBook(
    {
      rows: [
        { salesman: "Tina White", slsmanCodes: ["14"], amount: 100.01 },
        { salesman: "Paul Raines", slsmanCodes: ["18"], amount: 40.25 },
        { salesman: "Mark Fields", slsmanCodes: ["32"], amount: 250.5 },
      ],
      periodLabel: "Today",
      startDate: "2026-10-20",
      endDate: "2026-10-20",
    },
    { question: "highest salesman today" }
  );
  assert.deepEqual(
    book.rows.map(function (row) {
      return row.salesman;
    }),
    ["Mark Fields", "Tina White", "Paul Raines"]
  );
  assert.equal(book.sort, "amount_desc");
  assert.ok(book.rows[0].amount > book.rows[1].amount);
  assert.ok(book.rows[1].amount > book.rows[2].amount);
});

test("combined CPG+BF equals the sum of singles for the same range", function () {
  const today = resolveAskPeriod("sales today", {}, NOW);
  const cpg = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: scope("single", ["cpg"]),
    startDate: today.startDate,
    endDate: today.endDate,
  });
  const bf = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: scope("single", ["bf"]),
    startDate: today.startDate,
    endDate: today.endDate,
  });
  const combined = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: scope("combined", ["cpg", "bf"]),
    startDate: today.startDate,
    endDate: today.endDate,
  });
  assert.equal(combined.total, roundMoney(cpg.total + bf.total, 2));
  assert.equal(combined.invoiceCount, cpg.invoiceCount + bf.invoiceCount);
  assert.equal(shapeAskSalesBook(combined).total, combined.total);
});

test("restricted-rep lock returns only that rep, never other reps or company totals", function () {
  const ytd = resolveAskPeriod("YTD sales", {}, NOW);
  const lockedScope = scope("single", ["cpg"], { cpg: ["14"] });
  const locked = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: lockedScope,
    startDate: ytd.startDate,
    endDate: ytd.endDate,
  });
  const book = shapeAskSalesBook(locked, { scope: lockedScope });
  assert.equal(book.restricted, true);
  assert.equal(book.rows.length, 1);
  assert.equal(book.rows[0].salesman, "Tina White");
  assert.equal(book.total, book.rows[0].amount);
  const company = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: scope("single", ["cpg"]),
    startDate: ytd.startDate,
    endDate: ytd.endDate,
  });
  assert.ok(company.total > book.total);
  assert.ok(company.rows.length > 1);
  const table = renderAskSalesTable(book);
  assert.match(table, /Tina White/);
  assert.doesNotMatch(table, /Mark Fields/);
  assert.doesNotMatch(table, /Paul Raines/);
});

test("verbatim-number guard replaces invented currency with the tool table", function () {
  const book = shapeAskSalesBook({
    rows: [{ salesman: "Tina White", slsmanCodes: ["14"], amount: 100.01 }],
    periodLabel: "Today",
    periodKey: "today",
    startDate: "2026-10-20",
    endDate: "2026-10-20",
  });
  const table = renderAskSalesTable(book);
  const guarded = guardAskSalesAnswer("Today total $9,999,999.00 from Sales by salesman.", book, [book]);
  assert.equal(guarded.replaced, true);
  assert.equal(guarded.answer, table);
  assert.equal(answerUsesOnlyToolMoney(table, [book]), true);
  assert.equal(answerUsesOnlyToolMoney("Today total $9,999,999.00", [book]), false);
});

test("determinism: five mocked-model runs return identical numbers", function () {
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Mark Fields", slsmanCodes: ["32"], amount: 250.5 },
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 100.01 },
    ],
    periodLabel: "Today",
    periodKey: "today",
    startDate: "2026-10-20",
    endDate: "2026-10-20",
  });
  const table = renderAskSalesTable(book);
  const answers: string[] = [];
  for (let i = 0; i < 5; i++) {
    const invented = i % 2 === 0 ? "Today total $1,657,980.95" : "I add the rows: $999.99 and $12.00";
    answers.push(applyAskSalesFinalAnswer("sales today", invented, book, [book]));
  }
  assert.equal(answers.length, 5);
  for (let i = 0; i < answers.length; i++) {
    assert.equal(answers[i], table);
    assert.match(answers[i], /\$250\.50/);
    assert.match(answers[i], /\$100\.01/);
    assert.doesNotMatch(answers[i], /\$1,657,980\.95/);
  }
});

test("Ask sales answers use temperature 0 and a server-side period", function () {
  const src = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(src, /temperature:\s*0/);
  assert.match(src, /resolveAskPeriod/);
  assert.match(src, /renderAskSalesTable/);
});

test("parity: ask today/MTD/YTD sales equal the Invoice Dashboard overview loader", function () {
  const cpg = scope("single", ["cpg"]);
  const today = resolveAskPeriod("sales today", {}, NOW);
  const mtd = resolveAskPeriod("sales MTD", {}, NOW);
  const ytd = resolveAskPeriod("sales YTD", {}, NOW);
  const cases = [
    { name: "today", period: today },
    { name: "mtd", period: mtd },
    { name: "ytd", period: ytd },
  ];
  for (let i = 0; i < cases.length; i++) {
    const dash = invoiceOverviewSalesFromHeaders(HEADERS, {
      scope: cpg,
      startDate: cases[i].period.startDate,
      endDate: cases[i].period.endDate,
    });
    const ask = shapeAskSalesBook(dash, { scope: cpg, question: "sales " + cases[i].name });
    assert.equal(ask.total, dash.total, cases[i].name + " total");
    assert.equal(ask.total, sumRows(ask.rows), cases[i].name + " tie");
    assert.equal(ask.startDate, cases[i].period.startDate);
    assert.equal(ask.endDate, cases[i].period.endDate);
  }
  const todayDash = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: cpg,
    startDate: today.startDate,
    endDate: today.endDate,
  });
  const ytdDash = invoiceOverviewSalesFromHeaders(HEADERS, {
    scope: cpg,
    startDate: ytd.startDate,
    endDate: ytd.endDate,
  });
  assert.ok(ytdDash.total > todayDash.total);
  const href = dashHref("/invoice-dash/overview", { year: "", month: "", salesman: "" }, askSalesHrefRange(today));
  assert.match(href, /from=2026-10-20/);
  assert.match(href, /to=2026-10-20/);
  assert.doesNotMatch(href, /year=2026/);
  const hook = readFileSync(new URL("../useInvoiceQuery.ts", import.meta.url), "utf8");
  assert.match(hook, /searchParams.get\("from"\)/);
  assert.match(hook, /searchParams.get\("to"\)/);
  assert.match(hook, /params.set\("from", from\)/);
  assert.match(hook, /params.set\("to", to\)/);
});
