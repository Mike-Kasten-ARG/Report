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
  answerUsesOnlyToolGrounding,
  answerUsesOnlyToolMoney,
  applyAskSalesFinalAnswer,
  askSalesHrefRange,
  guardAskSalesAnswer,
  renderAskSalesTable,
  shapeAskSalesBook,
} from "./salesAnswer";

const CPG = { id: "11111111-1111-1111-1111-111111111111", tag: "cpg", name: "Consolidated Paper Group" };
const BF = { id: "22222222-2222-2222-2222-222222222222", tag: "bf", name: "BF" };
const SUP = { id: "77777777-7777-7777-7777-777777777777", tag: "sup", name: "SUP" };
const YB = { id: "88888888-8888-8888-8888-888888888888", tag: "yb", name: "Hermes" };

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
    if (tag === "bf") return BF;
    if (tag === "sup") return SUP;
    if (tag === "yb") return YB;
    return CPG;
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

const ST_CPG_HEADERS = [
  { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 100.0, inv_date: "2026-10-16" },
  { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: -20.0, inv_date: "2026-10-16" },
  { tenant_tag: "cpg", slsman: "18", slmn_name_full: "Paul Raines", mdse: 40.25, inv_date: "2026-10-02" },
  { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 900.0, inv_date: "2026-01-15" },
  { tenant_tag: "sup", slsman: "32", slmn_name_full: "Mark Fields", mdse: 2146770.07, inv_date: "2026-10-20" },
  { tenant_tag: "sup", slsman: "32", slmn_name_full: "Mark Fields", mdse: 50000.0, inv_date: "2026-01-15" },
  { tenant_tag: "cpg", slsman: "99", slmn_name_full: "Skip SP", mdse: 8888.88, inv_date: "2026-10-20", prod: "SP" },
];

test("st_cpg CPG-only never sees SUP Mark Fields for today/MTD/YTD", function () {
  const cpg = scope("single", ["cpg"]);
  const windows = [
    resolveAskPeriod("sales today", {}, NOW),
    resolveAskPeriod("sales MTD", {}, NOW),
    resolveAskPeriod("sales YTD", {}, NOW),
  ];
  for (let i = 0; i < windows.length; i++) {
    const dash = invoiceOverviewSalesFromHeaders(ST_CPG_HEADERS, {
      scope: cpg,
      startDate: windows[i].startDate,
      endDate: windows[i].endDate,
    });
    const book = shapeAskSalesBook(dash, { scope: cpg, question: windows[i].label + " sales" });
    const names = book.rows
      .map(function (row) {
        return row.salesman;
      })
      .join(" ");
    assert.equal(names.indexOf("Mark Fields") < 0, true, windows[i].key + " names " + names);
    assert.equal(names.indexOf("Skip SP") < 0, true, windows[i].key + " SP");
    for (let r = 0; r < book.rows.length; r++) {
      assert.notEqual(String(book.rows[r].tenantTag || "").toLowerCase(), "sup");
    }
    assert.equal(book.total, sumRows(book.rows), windows[i].key + " tie");
    assert.notEqual(book.total, 2146770.07);
  }
});

test("a Date last invoice for 2026-10-16 prints YYYY-MM-DD in the $0-today answer", function () {
  const book = shapeAskSalesBook({
    rows: [],
    total: 0,
    periodLabel: "Today",
    periodKey: "today",
    startDate: "2026-10-20",
    endDate: "2026-10-20",
    lastInvoiceDate: new Date("2026-10-16"),
  });
  assert.equal(book.lastInvoiceDate, "2026-10-16");
  const table = renderAskSalesTable(book);
  assert.match(table, /\$0\.00/);
  assert.match(table, /Last invoice in this book: 2026-10-16/);
  assert.doesNotMatch(table, /Fri Oct/);
  const loadSrc = readFileSync(new URL("../invoiceOverviewLoad.ts", import.meta.url), "utf8");
  assert.match(loadSrc, /calendarIsoDay\(lastRows\[0\]\.last_invoice\)/);
  assert.doesNotMatch(loadSrc, /String\(lastRows\[0\]\.last_invoice\)\.slice\(0,\s*10\)/);
});

test("today with no invoices is $0.00 and states the last invoice date", function () {
  const cpg = scope("single", ["cpg"]);
  const today = resolveAskPeriod("sales today", {}, NOW);
  const dash = invoiceOverviewSalesFromHeaders(ST_CPG_HEADERS, {
    scope: cpg,
    startDate: today.startDate,
    endDate: today.endDate,
  });
  const book = shapeAskSalesBook(
    Object.assign({}, dash, { periodLabel: "Today", periodKey: "today" }),
    { scope: cpg, question: "sales today" }
  );
  assert.equal(book.total, 0);
  assert.equal(book.rows.length, 0);
  assert.equal(book.lastInvoiceDate, "2026-10-16");
  const table = renderAskSalesTable(book);
  assert.match(table, /\$0\.00/);
  assert.match(table, /Last invoice in this book: 2026-10-16/);
  assert.doesNotMatch(table, /YTD/);
  assert.doesNotMatch(table, /Mark Fields/);
});

test("sales is net of credits; SP skip invoices are excluded", function () {
  const cpg = scope("single", ["cpg"]);
  const mtd = resolveAskPeriod("sales MTD", {}, NOW);
  const dash = invoiceOverviewSalesFromHeaders(ST_CPG_HEADERS, {
    scope: cpg,
    startDate: mtd.startDate,
    endDate: mtd.endDate,
  });
  const book = shapeAskSalesBook(dash, { scope: cpg, question: "sales MTD" });
  assert.equal(book.total, 120.25);
  const tina = book.rows.filter(function (row) {
    return row.salesman === "Tina White";
  })[0];
  assert.equal(tina.amount, 80);
  assert.equal(book.total, sumRows(book.rows));
});

test("get_sales cache key includes the tenant set", function () {
  const src = readFileSync(new URL("../askTools.ts", import.meta.url), "utf8");
  const start = src.indexOf('name: "get_sales"');
  const next = src.indexOf("name: \"get_top_customers\"", start);
  const body = src.slice(start, next > start ? next : start + 4000);
  assert.match(body, /runtimeCacheKey/);
  assert.match(body, /tenantScope\.cacheKey/);
  assert.match(body, /ask-sales-book/);
  assert.doesNotMatch(body, /LIMIT 20/);
  assert.doesNotMatch(body, /\/api\/sales/);
});

test("verbatim guard catches unformatted numbers, compact millions, and foreign names", function () {
  const book = shapeAskSalesBook({
    rows: [{ salesman: "Tina White", slsmanCodes: ["14"], amount: 1657980.95 }],
    periodLabel: "YTD",
    periodKey: "ytd",
    startDate: "2026-01-01",
    endDate: "2026-10-20",
  });
  assert.equal(answerUsesOnlyToolMoney("Tina White $1,657,980.95", [book]), true);
  assert.equal(answerUsesOnlyToolMoney("About $1.7 million", [book]), true);
  assert.equal(answerUsesOnlyToolMoney("$1.6 million", [book]), false);
  assert.equal(answerUsesOnlyToolMoney("2,146,770.07", [book]), false);
  assert.equal(answerUsesOnlyToolMoney("2.1M", [book]), false);
  const leaked = guardAskSalesAnswer("Mark Fields 2,146,770.07 and 2.1M", book, [book]);
  assert.equal(leaked.replaced, true);
  assert.doesNotMatch(leaked.answer, /Mark Fields/);
  assert.doesNotMatch(leaked.answer, /2,146,770/);
});

test("SUP history then a CPG question leaks no SUP name or figure across tools", function () {
  const history = [
    { role: "user", content: "YTD sales", tenantId: "sup" },
    { role: "assistant", content: "YTD total $2,146,770.07 from Mark Fields." },
  ];
  const extra = { history: history, question: "sales today" };
  const tools = [
    {
      name: "get_sales",
      payload: { rows: [{ salesman: "Tina White", amount: 80 }], total: 80 },
    },
    {
      name: "get_invoice_kpis",
      payload: { totalRevenue: 1657980.95, grossProfitPct: 18.2 },
    },
    {
      name: "get_top_customers",
      payload: { customers: [{ customer: "Acme Lighting", sales: 400.25 }] },
    },
    {
      name: "get_executive_overview",
      payload: { ytd: 1657980.95, mtd: 120.25 },
    },
  ];
  for (let i = 0; i < tools.length; i++) {
    const invented =
      "CPG looks fine. Mark Fields still has 2,146,770.07 which is about 2.1M or $1.6 million.";
    const guarded = guardAskSalesAnswer(invented, null, [tools[i].payload], extra);
    assert.equal(guarded.replaced, true, tools[i].name);
    assert.doesNotMatch(guarded.answer, /Mark Fields/, tools[i].name);
    assert.doesNotMatch(guarded.answer, /2,146,770/, tools[i].name);
    assert.doesNotMatch(guarded.answer, /2\.1M/, tools[i].name);
    assert.equal(
      answerUsesOnlyToolGrounding(invented, [tools[i].payload], extra),
      false,
      tools[i].name
    );
  }
});

test("in-memory rows with no invoice date are excluded", function () {
  const cpg = scope("single", ["cpg"]);
  const today = resolveAskPeriod("sales today", {}, NOW);
  const headers = ST_CPG_HEADERS.concat([
    { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 9999.99, inv_date: "" },
    { tenant_tag: "cpg", slsman: "18", slmn_name_full: "Paul Raines", mdse: 111.11 },
  ]);
  const dash = invoiceOverviewSalesFromHeaders(headers, {
    scope: cpg,
    startDate: today.startDate,
    endDate: today.endDate,
  });
  assert.equal(dash.total, 0);
  assert.equal(dash.lastInvoiceDate, "2026-10-16");
});

test("combined labels use tenantUiLabel, never internal names", function () {
  const combined = scope("combined", ["yb", "cpg"]);
  const headers = [
    { tenant_tag: "yb", slsman: "1", slmn_name_full: "Pat Lee", mdse: 50, inv_date: "2026-10-20" },
    { tenant_tag: "cpg", slsman: "14", slmn_name_full: "Tina White", mdse: 80, inv_date: "2026-10-20" },
  ];
  const dash = invoiceOverviewSalesFromHeaders(headers, {
    scope: combined,
    startDate: "2026-10-20",
    endDate: "2026-10-20",
  });
  const labels = dash.rows.map(function (row) {
    return String(row.tenant || "");
  });
  assert.equal(labels.indexOf("Y&B") >= 0, true, labels.join(","));
  assert.equal(labels.indexOf("Hermes") < 0, true, labels.join(","));
  const table = renderAskSalesTable(shapeAskSalesBook(dash, { scope: combined }));
  assert.match(table, /Y&B/);
  assert.doesNotMatch(table, /Hermes/);
});

test("Ask run drops untagged history for data answers and does not hard-lock every tool period", function () {
  const src = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(src, /selectAskHistory/);
  assert.match(src, /dataAnswer:\s*needsGrounding\(question\)/);
  assert.match(src, /askPeriodLocked\(period,\s*salesBookQuestion\)/);
  assert.doesNotMatch(src, /periodLocked:\s*true/);
});
