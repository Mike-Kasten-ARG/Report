import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agingApiHref,
  agingLettersPath,
  agingSummaryFromBucketRows,
  bucketIdFromDaysPastDue,
  buildAgingBucketDetail,
  buildAgingSummary,
  COLLECTIONS_AGING_BUCKETS,
  COLLECTIONS_AGING_API,
  COLLECTIONS_AGING_TODAY_SQL,
  COLLECTIONS_LETTERS_PATH,
  collectionsAgingTodaySql,
  daysPastDueOnNyCalendar,
  displayDaysPastDue,
  invoiceIsOverdue,
  normalizeAgingInvoice,
  agingBucketSqlBounds,
  agingLiteFromSearch,
  parseAgingBucketParam,
  type CollectionsAgingInvoice,
} from "./aging";
import { nyCalendarIso } from "../years";
import { parseLetterTemplateCode } from "./letters";
import { toHomepageAgingBuckets } from "./agingHomepage";

function invoice(partial: Partial<CollectionsAgingInvoice> & { daysPastDueRaw?: number | null }): CollectionsAgingInvoice {
  return normalizeAgingInvoice({
    invoiceNum: "INV-1",
    invoiceDate: "2026-06-01",
    dueDate: "2026-07-01",
    dueDateUnknown: false,
    customerKey: "C1",
    customerName: "Acme Electric",
    balance: 1000,
    totalAmount: 1000,
    terms: "N30",
    branch: "DAL",
    salesman: "Pat",
    ...partial,
  });
}

test("days-past-due buckets are half-open and 120+ starts at 120", function () {
  assert.equal(bucketIdFromDaysPastDue(-12), "0-30");
  assert.equal(bucketIdFromDaysPastDue(0), "0-30");
  assert.equal(bucketIdFromDaysPastDue(29), "0-30");
  assert.equal(bucketIdFromDaysPastDue(30), "30-60");
  assert.equal(bucketIdFromDaysPastDue(59), "30-60");
  assert.equal(bucketIdFromDaysPastDue(60), "60-90");
  assert.equal(bucketIdFromDaysPastDue(89), "60-90");
  assert.equal(bucketIdFromDaysPastDue(90), "90-120");
  assert.equal(bucketIdFromDaysPastDue(119), "90-120");
  assert.equal(bucketIdFromDaysPastDue(120), "120+");
  assert.equal(bucketIdFromDaysPastDue(400), "120+");
  assert.equal(bucketIdFromDaysPastDue(null, true), "0-30");
  assert.equal(displayDaysPastDue(-5), 0);
  assert.equal(invoiceIsOverdue(0), false);
  assert.equal(invoiceIsOverdue(1), true);
  assert.equal(invoiceIsOverdue(40, true), false);
  assert.deepEqual(
    COLLECTIONS_AGING_BUCKETS.map(function (row) {
      return row.id;
    }),
    ["0-30", "30-60", "60-90", "90-120", "120+"]
  );
});

test("bucket path aliases decode 120+ and underscores", function () {
  assert.equal(parseAgingBucketParam("0-30"), "0-30");
  assert.equal(parseAgingBucketParam("30_60"), "30-60");
  assert.equal(parseAgingBucketParam("120+"), "120+");
  assert.equal(parseAgingBucketParam("120%2B"), "120+");
  assert.equal(parseAgingBucketParam("120 plus"), "120+");
  assert.equal(parseAgingBucketParam("120plus"), "120+");
  assert.equal(parseAgingBucketParam("nope"), null);
  assert.equal(parseAgingBucketParam("invoices"), null);
  assert.equal(agingApiHref("120+"), COLLECTIONS_AGING_API + "/" + encodeURIComponent("120+"));
  assert.equal(agingLettersPath("60-90"), COLLECTIONS_LETTERS_PATH + "?bucket=" + encodeURIComponent("60-90"));
});

test("lite aging requests are opt-in and SQL bounds keep unknown due dates in 0-30", function () {
  assert.equal(agingLiteFromSearch(new URLSearchParams()), false);
  assert.equal(agingLiteFromSearch(new URLSearchParams("lite=1")), true);
  assert.equal(agingLiteFromSearch(new URLSearchParams("lite=0")), false);
  assert.equal(agingLiteFromSearch(new URLSearchParams("full=1")), false);
  assert.deepEqual(agingBucketSqlBounds("0-30"), { minDays: 0, maxDaysExclusive: 30, includeUnknownDue: true });
  assert.deepEqual(agingBucketSqlBounds("90-120"), { minDays: 90, maxDaysExclusive: 120, includeUnknownDue: false });
  assert.deepEqual(agingBucketSqlBounds("120+"), { minDays: 120, maxDaysExclusive: null, includeUnknownDue: false });
});

test("summary rolls $ and counts per bucket without mixing customers across buckets", function () {
  const invoices = [
    invoice({ invoiceNum: "A", daysPastDueRaw: 10, balance: 100, customerKey: "C1" }),
    invoice({ invoiceNum: "B", daysPastDueRaw: 45, balance: 200, customerKey: "C1" }),
    invoice({ invoiceNum: "C", daysPastDueRaw: 200, balance: 400, customerKey: "C2", customerName: "Beta" }),
    invoice({ invoiceNum: "ZERO", daysPastDueRaw: 80, balance: 0, customerKey: "C3" }),
  ];
  const summary = buildAgingSummary(invoices);
  const byId: Record<string, (typeof summary.buckets)[number]> = {};
  for (let i = 0; i < summary.buckets.length; i++) byId[summary.buckets[i].id] = summary.buckets[i];
  assert.equal(byId["0-30"].balance, 100);
  assert.equal(byId["0-30"].invoiceCount, 1);
  assert.equal(byId["0-30"].customerCount, 1);
  assert.equal(byId["30-60"].balance, 200);
  assert.equal(byId["30-60"].customerCount, 1);
  assert.equal(byId["120+"].balance, 400);
  assert.equal(byId["120+"].lettersPath.indexOf("bucket=") >= 0, true);
  assert.equal(summary.totals.balance, 700);
  assert.equal(summary.totals.invoiceCount, 3);
  assert.equal(summary.totals.customerCount, 2);
  assert.equal(summary.totals.overdueInvoiceCount, 3);
});

test("bucket drill lists only that bucket's invoices and keeps customer open AR", function () {
  const invoices = [
    invoice({ invoiceNum: "CUR", daysPastDueRaw: 5, balance: 50, customerKey: "C1" }),
    invoice({ invoiceNum: "MID", daysPastDueRaw: 70, balance: 300, customerKey: "C1" }),
    invoice({ invoiceNum: "OLD", daysPastDueRaw: 70, balance: 80, customerKey: "C2", customerName: "Beta" }),
  ];
  const detail = buildAgingBucketDetail(invoices, "60-90");
  assert.equal(detail.bucket.id, "60-90");
  assert.equal(detail.customers.length, 2);
  assert.equal(detail.customers[0].customerKey, "C1");
  assert.equal(detail.customers[0].balance, 300);
  assert.equal(detail.customers[0].openBalance, 350);
  assert.equal(detail.customers[0].invoiceCount, 1);
  assert.equal(detail.customers[0].invoices[0].invoiceNum, "MID");
  assert.equal(detail.customers[0].invoices[0].letterAssignment, null);
  assert.equal(detail.totals.balance, 380);
});

test("customer and q filters apply before grouping", function () {
  const invoices = [
    invoice({ invoiceNum: "1", customerKey: "C1", customerName: "Acme Electric", daysPastDueRaw: 40, balance: 10 }),
    invoice({ invoiceNum: "2", customerKey: "C2", customerName: "Beta Hardware", daysPastDueRaw: 40, balance: 20 }),
  ];
  const byCustomer = buildAgingBucketDetail(invoices, "30-60", { customer: "C2" });
  assert.equal(byCustomer.customers.length, 1);
  assert.equal(byCustomer.customers[0].customerKey, "C2");
  const byQ = buildAgingSummary(invoices, { q: "acme" });
  assert.equal(byQ.totals.customerCount, 1);
  assert.equal(byQ.totals.balance, 10);
});

test("unknown due dates sit in 0-30 and are not overdue", function () {
  const row = normalizeAgingInvoice({
    invoiceNum: "ND",
    dueDate: null,
    dueDateUnknown: true,
    daysPastDueRaw: null,
    customerKey: "C9",
    customerName: "No Due",
    balance: 25,
  });
  assert.equal(row.bucketId, "0-30");
  assert.equal(row.overdue, false);
  assert.equal(row.daysPastDue, 0);
  const summary = buildAgingSummary([row]);
  assert.equal(summary.totals.unknownDueDateInvoices, 1);
  assert.equal(summary.totals.unknownDueDateBalance, 25);
  assert.equal(summary.totals.overdueInvoiceCount, 0);
});

test("letter template codes match Coder 3 reminder / past-due / final-notice", function () {
  assert.equal(parseLetterTemplateCode(" Past due "), "past-due");
  assert.equal(parseLetterTemplateCode("notice-1"), "reminder");
  assert.equal(parseLetterTemplateCode("final"), "final-notice");
  assert.equal(parseLetterTemplateCode(""), null);
});

test("schema notes defer letter assignments to Coder 3 (no second table)", function () {
  const sql = readFileSync(join(process.cwd(), "app/lib/collections/schema.sql"), "utf8");
  assert.equal(/letter-assignments\.sql/.test(sql), true);
  assert.equal(/letter_type_id/.test(sql), true);
  assert.equal(/CREATE TABLE/.test(sql), false);
  assert.equal(/Email is out of scope/.test(sql), true);
});

test("homepage cards project shared summary onto openAmount + lettersPath without extra SQL", function () {
  const invoices = [
    invoice({ invoiceNum: "A", daysPastDueRaw: 10, balance: 100, customerKey: "C1" }),
    invoice({ invoiceNum: "B", daysPastDueRaw: 200, balance: 400, customerKey: "C2", customerName: "Beta" }),
  ];
  const mapped = toHomepageAgingBuckets(buildAgingSummary(invoices));
  assert.equal(mapped.buckets.length, 5);
  assert.equal(mapped.buckets[0].id, "0-30");
  assert.equal(mapped.buckets[0].openAmount, 100);
  assert.equal(mapped.buckets[0].customerCount, 1);
  assert.equal(mapped.buckets[0].currency, "USD");
  assert.equal(mapped.buckets[0].lettersPath, agingLettersPath("0-30"));
  assert.equal(mapped.buckets[4].id, "120+");
  assert.equal(mapped.buckets[4].openAmount, 400);
  assert.equal(mapped.buckets[4].lettersPath, agingLettersPath("120+"));
  assert.equal(mapped.totals.openAmount, 500);
  assert.equal(mapped.totals.customerCount, 2);
});

test("agingSummaryFromBucketRows rolls SQL GROUP BY grain onto homepage cards", function () {
  const summary = agingSummaryFromBucketRows(
    [
      { bucketId: "0-30", balance: 100, invoiceCount: 2, customerCount: 1, overdueBalance: 40 },
      { bucketId: "90-120", balance: 90, invoiceCount: 1, customerCount: 1, overdueBalance: 90, overdueInvoiceCount: 1 },
      { bucketId: "120+", balance: 400, invoiceCount: 1, customerCount: 1, overdueBalance: 400, overdueInvoiceCount: 1 },
    ],
    { totalCustomerCount: 2 }
  );
  const byId: Record<string, (typeof summary.buckets)[number]> = {};
  for (let i = 0; i < summary.buckets.length; i++) byId[summary.buckets[i].id] = summary.buckets[i];
  assert.equal(summary.buckets.length, 5);
  assert.equal(byId["0-30"].balance, 100);
  assert.equal(byId["0-30"].invoiceCount, 2);
  assert.equal(byId["30-60"].balance, 0);
  assert.equal(byId["90-120"].balance, 90);
  assert.equal(byId["120+"].balance, 400);
  assert.equal(summary.totals.balance, 590);
  assert.equal(summary.totals.invoiceCount, 4);
  assert.equal(summary.totals.customerCount, 2);
  assert.equal(summary.totals.overdueInvoiceCount, 2);
  const cards = toHomepageAgingBuckets(summary);
  assert.equal(cards.totals.openAmount, 590);
  assert.equal(cards.buckets[0].lettersPath, agingLettersPath("0-30"));
});

test("days past due after 7 PM ET stay on the America/New_York calendar", function () {
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.equal(nyCalendarIso(after7pmEt), "2026-11-10");
  assert.equal(daysPastDueOnNyCalendar("2026-11-10", after7pmEt), 0);
  assert.equal(daysPastDueOnNyCalendar("2026-11-09", after7pmEt), 1);
  assert.equal(invoiceIsOverdue(daysPastDueOnNyCalendar("2026-11-10", after7pmEt)), false);
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, collectionsAgingTodaySql());
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
});

test("coming-soon aging stub is gone; invoices route stays a static path", function () {
  const stub = "Open AR aging is not available yet.";
  const loader = readFileSync(join(process.cwd(), "app/lib/collections/loadAging.ts"), "utf8");
  const cards = readFileSync(join(process.cwd(), "app/components/CollectionsAgingCards.tsx"), "utf8");
  const invoicesRoute = readFileSync(join(process.cwd(), "app/api/collections/aging/invoices/route.ts"), "utf8");
  const homepage = readFileSync(join(process.cwd(), "app/collections/homepage/page.tsx"), "utf8");
  assert.equal(loader.indexOf(stub) < 0, true);
  assert.equal(cards.indexOf(stub) < 0, true);
  assert.equal(cards.indexOf('fetch("/api/collections/aging")') >= 0, true);
  assert.equal(homepage.indexOf("CollectionsAgingCards") >= 0, true);
  assert.equal(invoicesRoute.indexOf("Static path") >= 0, true);
  assert.equal(invoicesRoute.indexOf("loadOpenArAgingInvoices") >= 0, true);
});
