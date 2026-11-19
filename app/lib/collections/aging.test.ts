import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  agingApiHref,
  agingLettersPath,
  agingSummaryFromBucketRows,
  bucketIdFromDaysPastDue,
  bucketIdFromDueDate,
  buildAgingBucketDetail,
  buildAgingSummary,
  COLLECTIONS_AGING_BUCKETS,
  COLLECTIONS_AGING_API,
  COLLECTIONS_AGING_TODAY_SQL,
  COLLECTIONS_LETTERS_PATH,
  collectionsAgingDaysPastDueSql,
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
import { collectionsBucketSqlCase } from "./buckets";
import { nyCalendarIso } from "../years";
import { warehouseDateSql } from "../openArOverdue";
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

test("days-past-due buckets are half-open, Current is not yet due, and 120+ starts at 120", function () {
  assert.equal(bucketIdFromDaysPastDue(-12), "current");
  assert.equal(bucketIdFromDaysPastDue(0), "current");
  assert.equal(bucketIdFromDaysPastDue(1), "1-30");
  assert.equal(bucketIdFromDaysPastDue(29), "1-30");
  assert.equal(bucketIdFromDaysPastDue(30), "30-60");
  assert.equal(bucketIdFromDaysPastDue(31), "30-60");
  assert.equal(bucketIdFromDaysPastDue(59), "30-60");
  assert.equal(bucketIdFromDaysPastDue(60), "60-90");
  assert.equal(bucketIdFromDaysPastDue(89), "60-90");
  assert.equal(bucketIdFromDaysPastDue(90), "90-120");
  assert.equal(bucketIdFromDaysPastDue(119), "90-120");
  assert.equal(bucketIdFromDaysPastDue(120), "120+");
  assert.equal(bucketIdFromDaysPastDue(400), "120+");
  assert.equal(bucketIdFromDaysPastDue(null, true), "current");
  assert.equal(displayDaysPastDue(-5), 0);
  assert.equal(invoiceIsOverdue(0), false);
  assert.equal(invoiceIsOverdue(1), true);
  assert.equal(invoiceIsOverdue(40, true), false);
  assert.deepEqual(
    COLLECTIONS_AGING_BUCKETS.map(function (row) {
      return row.id;
    }),
    ["current", "1-30", "30-60", "60-90", "90-120", "120+"]
  );
});

test("due today, due tomorrow, 1 day past due, and 31 days past due land in the right bucket", function () {
  const dueToday = invoice({ invoiceNum: "TODAY", daysPastDueRaw: 0, dueDate: "2026-11-10" });
  const dueTomorrow = invoice({ invoiceNum: "TOMORROW", daysPastDueRaw: -1, dueDate: "2026-11-11" });
  const oneDayPast = invoice({ invoiceNum: "D1", daysPastDueRaw: 1, dueDate: "2026-11-09" });
  const thirtyOnePast = invoice({ invoiceNum: "D31", daysPastDueRaw: 31, dueDate: "2026-10-10" });
  assert.equal(dueToday.bucketId, "current");
  assert.equal(dueToday.overdue, false);
  assert.equal(dueTomorrow.bucketId, "current");
  assert.equal(dueTomorrow.overdue, false);
  assert.equal(oneDayPast.bucketId, "1-30");
  assert.equal(oneDayPast.overdue, true);
  assert.equal(thirtyOnePast.bucketId, "30-60");
  assert.equal(thirtyOnePast.overdue, true);
  const summary = buildAgingSummary([dueToday, dueTomorrow, oneDayPast, thirtyOnePast]);
  const byId: Record<string, (typeof summary.buckets)[number]> = {};
  for (let i = 0; i < summary.buckets.length; i++) byId[summary.buckets[i].id] = summary.buckets[i];
  assert.equal(byId.current.invoiceCount, 2);
  assert.equal(byId.current.balance, 2000);
  assert.equal(byId.current.overdueBalance, 0);
  assert.equal(byId["1-30"].invoiceCount, 1);
  assert.equal(byId["1-30"].balance, 1000);
  assert.equal(byId["30-60"].invoiceCount, 1);
  assert.equal(byId["30-60"].balance, 1000);
  assert.equal(summary.totals.balance, 4000);
  assert.equal(summary.totals.overdueInvoiceCount, 2);
  assert.equal(summary.totals.overdueBalance, 2000);
});

test("bucket path aliases decode 120+ and underscores", function () {
  assert.equal(parseAgingBucketParam("current"), "current");
  assert.equal(parseAgingBucketParam("Current"), "current");
  assert.equal(parseAgingBucketParam("not-yet-due"), "current");
  assert.equal(parseAgingBucketParam("0-30"), "1-30");
  assert.equal(parseAgingBucketParam("1-30"), "1-30");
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

test("lite aging requests are opt-in and SQL bounds keep unknown due dates in Current", function () {
  assert.equal(agingLiteFromSearch(new URLSearchParams()), false);
  assert.equal(agingLiteFromSearch(new URLSearchParams("lite=1")), true);
  assert.equal(agingLiteFromSearch(new URLSearchParams("lite=0")), false);
  assert.equal(agingLiteFromSearch(new URLSearchParams("full=1")), false);
  assert.deepEqual(agingBucketSqlBounds("current"), { minDays: null, maxDaysExclusive: 1, includeUnknownDue: true });
  assert.deepEqual(agingBucketSqlBounds("1-30"), { minDays: 1, maxDaysExclusive: 30, includeUnknownDue: false });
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
  assert.equal(byId["1-30"].balance, 100);
  assert.equal(byId["1-30"].invoiceCount, 1);
  assert.equal(byId["1-30"].customerCount, 1);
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

test("unknown due dates sit in Current and are not overdue", function () {
  const row = normalizeAgingInvoice({
    invoiceNum: "ND",
    dueDate: null,
    dueDateUnknown: true,
    daysPastDueRaw: null,
    customerKey: "C9",
    customerName: "No Due",
    balance: 25,
  });
  assert.equal(row.bucketId, "current");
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
  assert.equal(mapped.buckets.length, 6);
  assert.equal(mapped.buckets[0].id, "current");
  assert.equal(mapped.buckets[1].id, "1-30");
  assert.equal(mapped.buckets[1].openAmount, 100);
  assert.equal(mapped.buckets[1].customerCount, 1);
  assert.equal(mapped.buckets[1].currency, "USD");
  assert.equal(mapped.buckets[1].lettersPath, agingLettersPath("1-30"));
  assert.equal(mapped.buckets[5].id, "120+");
  assert.equal(mapped.buckets[5].openAmount, 400);
  assert.equal(mapped.buckets[5].lettersPath, agingLettersPath("120+"));
  assert.equal(mapped.totals.openAmount, 500);
  assert.equal(mapped.totals.customerCount, 2);
});

test("agingSummaryFromBucketRows rolls SQL GROUP BY grain onto homepage cards", function () {
  const summary = agingSummaryFromBucketRows(
    [
      { bucketId: "1-30", balance: 100, invoiceCount: 2, customerCount: 1, overdueBalance: 40 },
      { bucketId: "90-120", balance: 90, invoiceCount: 1, customerCount: 1, overdueBalance: 90, overdueInvoiceCount: 1 },
      { bucketId: "120+", balance: 400, invoiceCount: 1, customerCount: 1, overdueBalance: 400, overdueInvoiceCount: 1 },
    ],
    { totalCustomerCount: 2 }
  );
  const byId: Record<string, (typeof summary.buckets)[number]> = {};
  for (let i = 0; i < summary.buckets.length; i++) byId[summary.buckets[i].id] = summary.buckets[i];
  assert.equal(summary.buckets.length, 6);
  assert.equal(byId["1-30"].balance, 100);
  assert.equal(byId["1-30"].invoiceCount, 2);
  assert.equal(byId["30-60"].balance, 0);
  assert.equal(byId["90-120"].balance, 90);
  assert.equal(byId["120+"].balance, 400);
  assert.equal(summary.totals.balance, 590);
  assert.equal(summary.totals.invoiceCount, 4);
  assert.equal(summary.totals.customerCount, 2);
  assert.equal(summary.totals.overdueInvoiceCount, 2);
  const cards = toHomepageAgingBuckets(summary);
  assert.equal(cards.totals.openAmount, 590);
  assert.equal(cards.buckets[1].lettersPath, agingLettersPath("1-30"));
});

test("JS days past due uses America/New_York, so due-today stays Current after 7 PM ET", function () {
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.equal(after7pmEt.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(nyCalendarIso(after7pmEt), "2026-11-10");
  assert.equal(daysPastDueOnNyCalendar("2026-11-10", after7pmEt), 0);
  assert.equal(bucketIdFromDueDate("2026-11-10", after7pmEt), "current");
  assert.equal(daysPastDueOnNyCalendar("2026-11-09", after7pmEt), 1);
  assert.equal(bucketIdFromDueDate("2026-11-09", after7pmEt), "1-30");
  assert.equal(daysPastDueOnNyCalendar("2026-10-12", after7pmEt), 29);
  assert.equal(bucketIdFromDueDate("2026-10-12", after7pmEt), "1-30");
  assert.equal(daysPastDueOnNyCalendar("2026-10-11", after7pmEt), 30);
  assert.equal(bucketIdFromDueDate("2026-10-11", after7pmEt), "30-60");
  assert.equal(daysPastDueOnNyCalendar(null, after7pmEt), null);
  assert.equal(bucketIdFromDueDate(null, after7pmEt), "current");
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, collectionsAgingTodaySql());
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
});

test("PGlite NY clock after 7 PM ET keeps due-today in Current (UTC date is already tomorrow)", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const nowExpr = "'2026-11-11 00:30:00+00'::timestamptz";
    const daysSql = collectionsAgingDaysPastDueSql("due_date", nowExpr);
    const bucketSql = collectionsBucketSqlCase("(" + daysSql + ")");
    const result = await db.query<{
      invoice_num: string;
      utc_days: number | null;
      ny_days: number | null;
      bucket_id: string;
      inv_date_bucket: string;
    }>(
      "SELECT invoice_num," +
        " CASE WHEN due_date IS NULL THEN NULL ELSE ((" +
        nowExpr +
        " AT TIME ZONE 'UTC')::date - due_date) END as utc_days," +
        " " +
        daysSql +
        " as ny_days," +
        " " +
        bucketSql +
        " as bucket_id," +
        " " +
        collectionsBucketSqlCase("((" + nowExpr + " AT TIME ZONE 'America/New_York')::date - inv_date)") +
        " as inv_date_bucket" +
        " FROM (SELECT invoice_num, " +
        warehouseDateSql("due_raw") +
        " as due_date, " +
        warehouseDateSql("inv_raw") +
        " as inv_date FROM (VALUES" +
        " ('due-today'::text, '11/10/2026'::text, '10/01/2026'::text)," +
        " ('due-1'::text, '11-09-2026'::text, '2026-10-01'::text)," +
        " ('due-29'::text, '20261012'::text, '09/01/2026'::text)," +
        " ('due-30'::text, '2026-10-11'::text, '20260901'::text)," +
        " ('unknown-due'::text, NULL::text, '20200101'::text)" +
        " ) AS raw(invoice_num, due_raw, inv_raw)) t"
    );
    const byNum: Record<string, (typeof result.rows)[number]> = {};
    for (let i = 0; i < result.rows.length; i++) byNum[result.rows[i].invoice_num] = result.rows[i];
    assert.equal(Number(byNum["due-today"].utc_days), 1);
    assert.equal(Number(byNum["due-today"].ny_days), 0);
    assert.equal(byNum["due-today"].bucket_id, "current");
    assert.equal(Number(byNum["due-1"].ny_days), 1);
    assert.equal(byNum["due-1"].bucket_id, "1-30");
    assert.equal(Number(byNum["due-29"].ny_days), 29);
    assert.equal(byNum["due-29"].bucket_id, "1-30");
    assert.equal(Number(byNum["due-30"].ny_days), 30);
    assert.equal(byNum["due-30"].bucket_id, "30-60");
    assert.equal(byNum["unknown-due"].ny_days, null);
    assert.equal(byNum["unknown-due"].bucket_id, "current");
    assert.equal(byNum["unknown-due"].inv_date_bucket, "120+");
  } finally {
    await db.close();
  }
});

test("Aging, Letters, and manager strip SQL age on America/New_York today, not CURRENT_DATE", function () {
  const eligible = readFileSync(join(process.cwd(), "app/lib/collections/loadEligibleInvoices.ts"), "utf8");
  const strip = readFileSync(join(process.cwd(), "app/lib/collections/loadManagerStrip.ts"), "utf8");
  const context = readFileSync(join(process.cwd(), "app/lib/collections/contextCustomers.ts"), "utf8");
  assert.equal(eligible.indexOf(COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(eligible.indexOf("CURRENT_DATE - x.due_date") < 0, true);
  assert.equal(eligible.indexOf("CURRENT_DATE::text as as_of") < 0, true);
  assert.equal(strip.indexOf(COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(strip.indexOf("CURRENT_DATE - due_date") < 0, true);
  assert.equal(context.indexOf(COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(context.indexOf("CURRENT_DATE - due_date") < 0, true);
  assert.equal(context.indexOf("CURRENT_DATE - inv_date") < 0, true);
  assert.equal(context.indexOf("WHEN due_date IS NULL THEN NULL") >= 0, true);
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
