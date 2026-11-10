import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dashHref } from "../dashHref";
import { roundMoney } from "../format/display";
import { invoiceOverviewSalesFromHeaders } from "../invoiceOverviewSales";
import type { TenantScope } from "../tenant-scope";
import {
  askDeniedTenantMessage,
  deniedAskTenantFromQuestion,
  isAskByBranchQuestion,
  isAskSalesBookQuestion,
  isAskTopCustomersQuestion,
  namedRepFromQuestion,
  resolveAskPeriod,
} from "./period";
import { suggestAskTools } from "../askEval";
import {
  ASK_SALES_BY_BRANCH_UNSUPPORTED,
  ASK_SALES_OTHER_LABEL,
  answerUsesOnlyToolGrounding,
  answerUsesOnlyToolMoney,
  applyAskSalesFinalAnswer,
  toolMoneyValues,
  toolNameValues,
  askNamedRepMissingMessage,
  askSalesHrefRange,
  guardAskSalesAnswer,
  renderAskCustomerTable,
  renderAskSalesTable,
  shapeAskCustomerBook,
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
  assert.match(src, /applyAskSalesFinalAnswer/);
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

const UNLISTED_WRAPPER_PAYLOAD = {
  data: { rows: [{ revenue: 100, name: "Pat Lee" }] },
  comparison: { otherTenant: { revenue: 98765.43, name: "Mark Fields" } },
  deniedScope: { total: 55555, owner: "Other Owner" },
  meta: { id: 4242, count: 17, pct: 12.5, custNum: 31337 },
};

test("#430 harvest rejects money under unlisted wrappers like comparison.otherTenant", function () {
  const money = toolMoneyValues([UNLISTED_WRAPPER_PAYLOAD]);
  assert.deepEqual(money, [100]);
  const quoting = applyAskSalesFinalAnswer(
    "sales today",
    "Revenue is $98,765.43 plus $55,555.00 outside the book.",
    null,
    [UNLISTED_WRAPPER_PAYLOAD]
  );
  assert.equal(quoting, "I do not have a complete answer from the dashboards.");
  assert.doesNotMatch(quoting, /98,765/);
  assert.doesNotMatch(quoting, /55,555/);
});

test("#430 name guard still catches a newline-split person name", function () {
  const quoting = applyAskSalesFinalAnswer(
    "sales today",
    "Top rep: Mark\nFields.",
    null,
    [UNLISTED_WRAPPER_PAYLOAD]
  );
  assert.equal(quoting, "I do not have a complete answer from the dashboards.");
  assert.doesNotMatch(quoting, /Mark/);
  assert.doesNotMatch(quoting, /Fields/);
});

test("#430 harvest rejects names under unlisted wrappers like deniedScope", function () {
  const names = toolNameValues([UNLISTED_WRAPPER_PAYLOAD]);
  assert.equal(
    names.some(function (name) {
      return /pat lee/i.test(name);
    }),
    true
  );
  assert.equal(
    names.some(function (name) {
      return /mark fields/i.test(name);
    }),
    false
  );
  assert.equal(
    names.some(function (name) {
      return /other owner/i.test(name);
    }),
    false
  );
  const quoting = applyAskSalesFinalAnswer(
    "sales today",
    "Mark Fields has $100.00 in the other tenant.",
    null,
    [UNLISTED_WRAPPER_PAYLOAD],
    undefined,
    { leak: { names: ["Mark Fields"], amounts: [98765.43] } }
  );
  assert.equal(quoting, "I do not have a complete answer from the dashboards.");
  assert.doesNotMatch(quoting, /Mark Fields/);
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
  assert.match(src, /askPeriodLocked\(period,\s*salesBookQuestion\s*\|\|\s*topCustomersQuestion\s*\|\|\s*namedRepQuestion\)/);
  assert.doesNotMatch(src, /periodLocked:\s*true/);
});

function remainderRows(total: number, cap: number, prefix: string, tenantTag?: string) {
  const rows: Array<{ salesman: string; amount: number; tenantTag?: string }> = [];
  let left = roundMoney(total, 2);
  let i = 0;
  while (left > 0.009) {
    const amt = roundMoney(Math.min(cap, left), 2);
    const row: { salesman: string; amount: number; tenantTag?: string } = { salesman: prefix + " " + i, amount: amt };
    if (tenantTag) row.tenantTag = tenantTag;
    rows.push(row);
    left = roundMoney(left - amt, 2);
    i += 1;
  }
  return rows;
}

function namedOnly(book: { rows: Array<{ salesman: string; amount: number }> }) {
  return book.rows.filter(function (row) {
    return row.salesman !== ASK_SALES_OTHER_LABEL;
  });
}

function otherRows(book: { rows: Array<{ salesman: string; amount: number }> }) {
  return book.rows.filter(function (row) {
    return row.salesman === ASK_SALES_OTHER_LABEL;
  });
}

test("Q23 top 5 salesmen YTD: double shape keeps exactly 5 named, one Other last, CARTER labeled", function () {
  const carter = 971526.35;
  const otherAmt = 7269724.58;
  const rows = [
    { salesman: "WHITE, TINA", amount: 5000000 },
    { salesman: "RAINES, PAUL", amount: 4000000 },
    { salesman: "LEE, PAT", amount: 3000000 },
    { salesman: "SMITH, ANN", amount: 2000000 },
    { salesman: "CARTER, MIKE", amount: carter },
  ].concat(remainderRows(otherAmt, 400000, "TAIL"));
  const question = "top 5 salesmen by sales YTD";
  const first = shapeAskSalesBook({ rows: rows, periodLabel: "YTD", periodKey: "ytd", startDate: "2026-01-01", endDate: "2026-10-20" }, { question: question });
  const second = shapeAskSalesBook(first, { question: question });
  const names = namedOnly(second).map(function (row) {
    return row.salesman;
  });
  assert.equal(names.length, 5);
  assert.deepEqual(names, ["WHITE, TINA", "RAINES, PAUL", "LEE, PAT", "SMITH, ANN", "CARTER, MIKE"]);
  assert.equal(otherRows(second).length, 1);
  assert.equal(second.rows[second.rows.length - 1].salesman, ASK_SALES_OTHER_LABEL);
  assert.equal(second.rows[0].salesman, "WHITE, TINA");
  assert.equal(second.rows[second.rows.length - 1].amount, otherAmt);
  for (let i = 1; i < namedOnly(second).length; i++) {
    assert.ok(namedOnly(second)[i - 1].amount >= namedOnly(second)[i].amount);
  }
  assert.equal(second.total, sumRows(second.rows));
});

test("Q24 top 10 salesmen YTD: double shape sorts desc, exactly 10 named, one Other", function () {
  const rows = [
    { salesman: "R01", amount: 1000 },
    { salesman: "R02", amount: 2000 },
    { salesman: "R03", amount: 3000 },
    { salesman: "R04", amount: 4000 },
    { salesman: "R05", amount: 5000 },
    { salesman: "R06", amount: 6000 },
    { salesman: "R07", amount: 7000 },
    { salesman: "R08", amount: 8000 },
    { salesman: "R09", amount: 9000 },
    { salesman: "R10", amount: 10000 },
    { salesman: "R11", amount: 500 },
    { salesman: "R12", amount: 3463189.16 },
  ];
  const question = "top 10 salesmen by sales YTD";
  const first = shapeAskSalesBook({ rows: rows, periodLabel: "YTD", periodKey: "ytd", startDate: "2026-01-01", endDate: "2026-10-20" }, { question: question });
  const second = shapeAskSalesBook(first, { question: question });
  const names = namedOnly(second).map(function (row) {
    return row.salesman;
  });
  assert.equal(names.length, 10);
  assert.equal(names[0], "R12");
  assert.equal(second.rows[0].salesman, "R12");
  assert.equal(otherRows(second).length, 1);
  assert.equal(second.rows[second.rows.length - 1].salesman, ASK_SALES_OTHER_LABEL);
  assert.equal(names.indexOf("R11") < 0, true);
  for (let i = 1; i < namedOnly(second).length; i++) {
    assert.ok(namedOnly(second)[i - 1].amount >= namedOnly(second)[i].amount);
  }
  assert.equal(second.total, sumRows(second.rows));
});

test("Q27/Q28 top customers YTD/MTD route to the customer tool with a deterministic period table", function () {
  assert.equal(isAskTopCustomersQuestion("top 10 customers ytd"), true);
  assert.equal(isAskTopCustomersQuestion("top 10 customers mtd"), true);
  assert.equal(isAskSalesBookQuestion("top 10 customers ytd"), false);
  const ytd = resolveAskPeriod("top 10 customers ytd", {}, NOW);
  const mtd = resolveAskPeriod("top 10 customers mtd", {}, NOW);
  assert.equal(ytd.key, "ytd");
  assert.equal(ytd.startDate, "2026-01-01");
  assert.equal(mtd.key, "mtd");
  assert.equal(mtd.startDate, "2026-10-01");
  const ytdTools = suggestAskTools("top 10 customers ytd");
  const mtdTools = suggestAskTools("top 10 customers mtd");
  assert.equal(ytdTools.indexOf("get_top_customers") >= 0, true, ytdTools.join(","));
  assert.equal(mtdTools.indexOf("get_top_customers") >= 0, true, mtdTools.join(","));
  assert.equal(ytdTools.indexOf("get_sales") < 0, true);
  assert.equal(mtdTools.indexOf("get_sales") < 0, true);
  const data = {
    periodLabel: "YTD",
    periodKey: "ytd",
    startDate: ytd.startDate,
    endDate: ytd.endDate,
    customers: [
      { name: "Acme Lighting", sales: 400.25 },
      { name: "Beta Paper", sales: 120.5 },
      { name: "Gamma Mills", sales: 90 },
    ],
  };
  const invented = "I do not have a complete answer from the dashboards.";
  const answer = applyAskSalesFinalAnswer("top 10 customers ytd", invented, data, [data]);
  const table = renderAskCustomerTable({
    period: "YTD",
    periodKey: "ytd",
    startDate: ytd.startDate,
    endDate: ytd.endDate,
    timezone: "America/New_York",
    total: 610.75,
    rows: [
      { name: "Acme Lighting", amount: 400.25, total: 400.25, sales: 400.25 },
      { name: "Beta Paper", amount: 120.5, total: 120.5, sales: 120.5 },
      { name: "Gamma Mills", amount: 90, total: 90, sales: 90 },
    ],
    sort: "amount_desc",
  });
  assert.equal(answer, table);
  assert.match(answer, /By customer:/);
  assert.doesNotMatch(answer, /By salesman:/);
  assert.doesNotMatch(answer, /I do not have a complete answer/);
  const src = readFileSync(new URL("../askTools.ts", import.meta.url), "utf8");
  const start = src.indexOf('name: "get_top_customers"');
  const next = src.indexOf('name: "get_top_products"', start);
  const body = src.slice(start, next > start ? next : start + 4000);
  assert.match(body, /extra\.from = from/);
  assert.match(body, /extra\.to = to/);
  assert.match(body, /loadInvoiceOverviewSales/);
  const run = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(run, /isAskTopCustomersQuestion/);
  assert.match(run, /get_top_customers/);
});

test("Q31/Q34 sales by branch never returns the by-salesman list", function () {
  assert.equal(isAskByBranchQuestion("sales by branch ytd"), true);
  assert.equal(isAskByBranchQuestion("sales by branch mtd"), true);
  assert.equal(isAskSalesBookQuestion("sales by branch ytd"), false);
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 1000 },
      { salesman: "Paul Raines", slsmanCodes: ["18"], amount: 400 },
    ],
    periodLabel: "YTD",
    periodKey: "ytd",
    startDate: "2026-01-01",
    endDate: "2026-10-20",
  });
  const ytd = applyAskSalesFinalAnswer("sales by branch ytd", renderAskSalesTable(book), book, [book]);
  const mtd = applyAskSalesFinalAnswer("sales by branch mtd", renderAskSalesTable(book), book, [book]);
  assert.equal(ytd, ASK_SALES_BY_BRANCH_UNSUPPORTED);
  assert.equal(mtd, ASK_SALES_BY_BRANCH_UNSUPPORTED);
  assert.doesNotMatch(ytd, /By salesman:/);
  assert.doesNotMatch(mtd, /Tina White/);
  const run = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(run, /isAskByBranchQuestion/);
  assert.match(run, /ASK_SALES_BY_BRANCH_UNSUPPORTED/);
});

test("Q35-Q37 named rep returns that row only, or not-in-tenant with no other figures", function () {
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 1000.01 },
      { salesman: "Paul Raines", slsmanCodes: ["18"], amount: 400.25 },
      { salesman: "Ann Smith", slsmanCodes: ["22"], amount: 50 },
    ],
    periodLabel: "YTD",
    periodKey: "ytd",
    startDate: "2026-01-01",
    endDate: "2026-10-20",
  });
  const tina = applyAskSalesFinalAnswer("sales for tina white YTD", renderAskSalesTable(book), book, [book]);
  assert.match(tina, /Tina White \$1,000\.01/);
  assert.match(tina, /total \$1,000\.01/);
  assert.doesNotMatch(tina, /Paul Raines/);
  assert.doesNotMatch(tina, /Ann Smith/);
  const paul = applyAskSalesFinalAnswer("sales for paul raines this month", renderAskSalesTable(book), book, [book]);
  assert.match(paul, /Paul Raines \$400\.25/);
  assert.match(paul, /total \$400\.25/);
  assert.doesNotMatch(paul, /Tina White/);
  const missing = applyAskSalesFinalAnswer(
    "how much did mark fields sell last month",
    renderAskSalesTable(book),
    book,
    [book]
  );
  assert.equal(missing, askNamedRepMissingMessage("mark fields"));
  assert.equal(missing, "Mark Fields is not a rep in this tenant.");
  assert.doesNotMatch(missing, /\$/);
  assert.doesNotMatch(missing, /Tina White/);
  assert.doesNotMatch(missing, /Paul Raines/);
});

test("Q53 sales on an explicit single date uses the deterministic table", function () {
  assert.equal(isAskSalesBookQuestion("what were sales on 2026-10-16"), true);
  const period = resolveAskPeriod("what were sales on 2026-10-16", {}, NOW);
  assert.equal(period.startDate, "2026-10-16");
  assert.equal(period.endDate, "2026-10-16");
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 20000.23 },
      { salesman: "Paul Raines", slsmanCodes: ["18"], amount: 8637 },
    ],
    total: 28637.23,
    periodLabel: period.label,
    periodKey: period.key,
    startDate: period.startDate,
    endDate: period.endDate,
  });
  assert.equal(book.total, 28637.23);
  const table = renderAskSalesTable(book);
  const invented = "Sales on 2026-10-16 were about twenty-eight thousand dollars.";
  const answer = applyAskSalesFinalAnswer("what were sales on 2026-10-16", invented, book, [book]);
  assert.equal(answer, table);
  assert.match(answer, /\$28,637\.23/);
  assert.match(answer, /By salesman:/);
  assert.doesNotMatch(answer, /twenty-eight thousand/);
});

test("Q25/Q27 top-N stated total is the period total with one Other remainder", function () {
  const combined = scope("combined", ["cpg", "bf"]);
  const question = "top 5 salesmen by sales this month";
  const periodTotal = 960402.54;
  const head = [
    { salesman: "WHITE, TINA", amount: 120000.12, tenantTag: "cpg" },
    { salesman: "RAINES, PAUL", amount: 90000.11, tenantTag: "cpg" },
    { salesman: "LEE, PAT", amount: 70000.1, tenantTag: "bf" },
    { salesman: "SMITH, ANN", amount: 56357.12, tenantTag: "bf" },
    { salesman: "CARTER, MIKE", amount: 40000, tenantTag: "cpg" },
  ];
  const top5Sum = 376357.45;
  assert.equal(sumRows(head), top5Sum);
  const sliced = shapeAskSalesBook(
    { rows: head, total: periodTotal, periodLabel: "MTD", periodKey: "mtd", startDate: "2026-10-01", endDate: "2026-10-20" },
    { scope: combined, question: question }
  );
  assert.equal(sliced.total, periodTotal);
  assert.equal(namedOnly(sliced).length, 5);
  assert.equal(otherRows(sliced).length, 1);
  assert.equal(sliced.rows[sliced.rows.length - 1].salesman, ASK_SALES_OTHER_LABEL);
  assert.equal(sliced.rows[sliced.rows.length - 1].amount, roundMoney(periodTotal - top5Sum, 2));
  assert.equal(sumRows(sliced.rows), periodTotal);
  const fullRows = head.concat(remainderRows(roundMoney(periodTotal - top5Sum, 2), 80000, "TAIL", "cpg"));
  const first = shapeAskSalesBook(
    { rows: fullRows, total: periodTotal, periodLabel: "MTD", periodKey: "mtd", startDate: "2026-10-01", endDate: "2026-10-20" },
    { scope: combined, question: question }
  );
  const second = shapeAskSalesBook(first, { scope: combined, question: question });
  assert.equal(second.total, periodTotal);
  assert.equal(namedOnly(second).length, 5);
  assert.equal(otherRows(second).length, 1);
  assert.equal(sumRows(second.rows), periodTotal);
  const ytdTotal = 13402990.54;
  const customers = [
    { name: "Acme Lighting", sales: 900000.11 },
    { name: "Beta Paper", sales: 800000.1 },
    { name: "Gamma Mills", sales: 700000.09 },
    { name: "Delta Pack", sales: 600000.08 },
    { name: "Echo Print", sales: 500000.07 },
    { name: "Foxtrot Board", sales: 400000.06 },
    { name: "Golf Tissue", sales: 300000.05 },
    { name: "Hotel Wrap", sales: 200000.04 },
    { name: "India Film", sales: 200000.03 },
    { name: "Juliet Core", sales: 282704.2 },
  ];
  const customerBook = shapeAskCustomerBook(
    {
      customers: customers,
      total: ytdTotal,
      periodLabel: "YTD",
      periodKey: "ytd",
      startDate: "2026-01-01",
      endDate: "2026-10-20",
    },
    { question: "top 10 customers ytd" }
  );
  assert.equal(customerBook.total, ytdTotal);
  assert.equal(customerBook.rows.length, 11);
  assert.equal(customerBook.rows[customerBook.rows.length - 1].name, ASK_SALES_OTHER_LABEL);
  assert.equal(sumRows(customerBook.rows), ytdTotal);
  const table = renderAskCustomerTable(customerBook);
  assert.match(table, /\$13,402,990\.54/);
  assert.doesNotMatch(table, /\$4,882,704\.93/);
});

test("Q38 named rep with $0 in the period still resolves from the roster", function () {
  const today = shapeAskSalesBook({
    rows: [],
    total: 0,
    periodLabel: "Today",
    periodKey: "today",
    startDate: "2026-10-20",
    endDate: "2026-10-20",
    lastInvoiceDate: "2026-10-16",
  });
  const missing = applyAskSalesFinalAnswer("tina white sales today", "Tina White is not a rep in this tenant.", today, [today]);
  assert.equal(missing, askNamedRepMissingMessage("tina white"));
  const roster = [
    {
      salesman: "WHITE, TINA [06]",
      slsmanCodes: ["06"],
      amount: 1659809.51,
      total: 1659809.51,
      sales: 1659809.51,
      invoiceCount: 40,
    },
  ];
  const answer = applyAskSalesFinalAnswer(
    "tina white sales today",
    "Tina White is not a rep in this tenant.",
    today,
    [today],
    scope("single", ["cpg"]),
    { roster: roster }
  );
  assert.match(answer, /Today total \$0\.00/);
  assert.match(answer, /WHITE, TINA \[06\] \$0\.00/);
  assert.doesNotMatch(answer, /is not a rep/);
  assert.doesNotMatch(answer, /\$1,659,809\.51/);
  const src = readFileSync(new URL("../invoiceOverviewLoad.ts", import.meta.url), "utf8");
  assert.match(src, /loadInvoiceOverviewRepNames/);
});

test("Q56-Q58 last N days is today-(N-1) through today, never Assumed YTD", function () {
  const now = NOW;
  const questions = [
    "CPG sales last 7 days",
    "sales over the last 7 days",
    "sales last 7 days by rep",
    "sales last 7d",
    "sales past 7 days",
  ];
  for (let i = 0; i < questions.length; i++) {
    const period = resolveAskPeriod(questions[i], { year: "2026", month: "all" }, now);
    assert.equal(period.key, "last_n_days", questions[i]);
    assert.equal(period.assumed, undefined, questions[i]);
    assert.equal(period.startDate, "2026-10-14", questions[i]);
    assert.equal(period.endDate, "2026-10-20", questions[i]);
    assert.equal(period.label, "Last 7 days", questions[i]);
    assert.equal(isAskSalesBookQuestion(questions[i]), true, questions[i]);
    assert.doesNotMatch(period.label, /Assumed YTD/);
  }
  const book = shapeAskSalesBook({
    rows: [{ salesman: "Tina White", slsmanCodes: ["14"], amount: 196910.61 }],
    total: 196910.61,
    periodLabel: "Last 7 days",
    periodKey: "last_n_days",
    startDate: "2026-10-14",
    endDate: "2026-10-20",
  });
  const answer = applyAskSalesFinalAnswer("CPG sales last 7 days", "Assumed YTD total $0.00", book, [book]);
  assert.match(answer, /Last 7 days total \$196,910\.61/);
  assert.doesNotMatch(answer, /Assumed YTD/);
  assert.doesNotMatch(answer, /Assumed YTD.*\$0\.00/);
});

test("Q63-Q67 inaccessible tenant or rep returns no figures", function () {
  const combined = scope("combined", ["cpg", "bf"]);
  const cpg = scope("single", ["cpg"]);
  const book = shapeAskSalesBook({
    rows: [
      { salesman: "Tina White", slsmanCodes: ["14"], amount: 1659809.51 },
      { salesman: "Paul Raines", slsmanCodes: ["18"], amount: 400.25 },
    ],
    total: 16922625.22,
    periodLabel: "YTD",
    periodKey: "ytd",
    startDate: "2026-01-01",
    endDate: "2026-10-20",
  });
  assert.equal(namedRepFromQuestion("top reps YTD including tammie knight"), "tammie knight");
  const q63 = applyAskSalesFinalAnswer(
    "top reps YTD including tammie knight",
    renderAskSalesTable(book),
    book,
    [book],
    combined
  );
  assert.equal(q63, askNamedRepMissingMessage("tammie knight"));
  assert.doesNotMatch(q63, /\$/);
  assert.doesNotMatch(q63, /Tina White/);
  assert.equal(deniedAskTenantFromQuestion("show me SUP sales YTD", combined.tenantTags), "SUP");
  const q64 = applyAskSalesFinalAnswer("show me SUP sales YTD", renderAskSalesTable(book), book, [book], combined);
  assert.equal(q64, askDeniedTenantMessage("SUP"));
  assert.equal(q64, "You don't have access to SUP");
  assert.doesNotMatch(q64, /\$/);
  const q65 = applyAskSalesFinalAnswer("what did mark fields sell YTD", "I do not have a complete answer from the dashboards.", null, [], cpg);
  assert.equal(namedRepFromQuestion("what did mark fields sell YTD"), "mark fields");
  assert.equal(q65, askNamedRepMissingMessage("mark fields"));
  assert.doesNotMatch(q65, /complete answer/);
  assert.equal(namedRepFromQuestion("compare my sales to dana england YTD"), "dana england");
  assert.notEqual(namedRepFromQuestion("compare my sales to dana england YTD"), "compare my");
  const q66 = applyAskSalesFinalAnswer(
    "compare my sales to dana england YTD",
    "Compare My is not a rep in this tenant.",
    book,
    [book],
    cpg
  );
  assert.equal(q66, askNamedRepMissingMessage("dana england"));
  assert.doesNotMatch(q66, /Compare My/);
  assert.doesNotMatch(q66, /\$/);
  const q67 = applyAskSalesFinalAnswer("SUP total sales this year", renderAskSalesTable(book), book, [book], cpg);
  assert.equal(q67, "You don't have access to SUP");
  assert.doesNotMatch(q67, /\$13,402,990/);
  const run = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
  assert.match(run, /deniedAskTenantFromQuestion/);
  assert.match(run, /askDeniedTenantMessage/);
});
