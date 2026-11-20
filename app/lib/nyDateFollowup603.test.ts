/**
 * Issue #603 leftovers from #555 / #563: non-late CURRENT_DATE paths
 * (purchasing recent receipts, executive-overview open SO age, AP overdue)
 * use America/New_York today.
 *
 * Clocks (EST, UTC-5 after 2026 DST end):
 *   7:30 PM ET Nov 10 = 2026-11-11 00:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  11:30 PM ET Nov 10 = 2026-11-11 04:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  12:30 AM ET Nov 11 = 2026-11-11 05:30:00+00  (NY 2026-11-11, UTC 2026-11-11)
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COLLECTIONS_AGING_TODAY_SQL,
  collectionsAgingTodaySql,
  daysPastDueOnNyCalendar,
  nyToday,
} from "./collections/aging";
import { RECENT_RECEIPT_DAYS } from "./purchasingQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { sqlDate } from "./sqlDate";
import { nyCalendarIso } from "./years";

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";
const RECEIPT_EDGE = "2026-10-27";
const SO_AGE_EDGE = "2026-08-12";
const AP_DUE_TODAY = "2026-11-10";

const CLOCKS = [
  {
    name: "19:30 ET",
    nowExpr: "'2026-11-11 00:30:00+00'::timestamptz",
    asOf: new Date("2026-11-11T00:30:00.000Z"),
    ny: NY_TODAY,
  },
  {
    name: "23:30 ET",
    nowExpr: "'2026-11-11 04:30:00+00'::timestamptz",
    asOf: new Date("2026-11-11T04:30:00.000Z"),
    ny: NY_TODAY,
  },
  {
    name: "00:30 ET next NY day",
    nowExpr: "'2026-11-11 05:30:00+00'::timestamptz",
    asOf: new Date("2026-11-11T05:30:00.000Z"),
    ny: NY_NEXT,
  },
] as const;

function repoSrc(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function utcTodaySql(nowExpr: string) {
  return "(" + nowExpr + " AT TIME ZONE 'UTC')::date";
}

test("#603 leftover SQL sites use NY today, not CURRENT_DATE", function () {
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, COLLECTIONS_AGING_TODAY_SQL);
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");

  const purchasing = repoSrc("app/lib/purchasingLib.ts");
  const overviewFn = purchasing.indexOf("export async function loadPurchasingOverview");
  const lateFn = purchasing.indexOf("export async function loadLateInbound");
  const overviewChunk = purchasing.slice(overviewFn, lateFn);
  assert.equal(overviewChunk.indexOf(' >= (" + QUOTE_DASHBOARD_TODAY_SQL + " - ') >= 0, true);
  assert.equal(overviewChunk.indexOf("CURRENT_DATE"), -1);
  assert.equal(purchasing.indexOf("CURRENT_DATE"), -1);

  const exec = repoSrc("app/lib/executiveOverview.ts");
  assert.equal(exec.indexOf(QUOTE_DASHBOARD_TODAY_SQL + " - (") >= 0, true);
  assert.equal(exec.indexOf(") < " + QUOTE_DASHBOARD_TODAY_SQL) >= 0, true);
  assert.equal(exec.indexOf("CURRENT_DATE"), -1);

  const files = [
    "app/lib/purchasingLib.ts",
    "app/lib/executiveOverview.ts",
    "app/lib/purchasingQuery.ts",
    "app/lib/lateInboundCopy.test.ts",
    "app/lib/nyDateFollowup603.test.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = repoSrc(files[i]);
    assert.equal(/\bfunction nyToday\b/.test(src), false, files[i] + " local nyToday");
    assert.equal(/\bfunction nyCalendarIso\b/.test(src), false, files[i] + " local nyCalendarIso");
    assert.equal(/\bfunction daysPastDueOnNyCalendar\b/.test(src), false, files[i] + " local daysPastDue");
  }
});

test("PGlite leftover CURRENT_DATE sites: receipts, SO age, AP overdue", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.receipts_clock (rec_date date NOT NULL);" +
        "INSERT INTO public.receipts_clock (rec_date) VALUES" +
        " ('" +
        RECEIPT_EDGE +
        "'::date)," +
        " ('2026-11-10'::date);" +
        "CREATE TABLE public.so_clock (so_date date NOT NULL, order_amt numeric NOT NULL);" +
        "INSERT INTO public.so_clock (so_date, order_amt) VALUES" +
        " ('" +
        SO_AGE_EDGE +
        "'::date, 100)," +
        " ('2026-11-10'::date, 40);" +
        "CREATE TABLE public.ap_clock (due_date date, balance numeric NOT NULL);" +
        "INSERT INTO public.ap_clock (due_date, balance) VALUES" +
        " ('" +
        AP_DUE_TODAY +
        "'::date, 75)," +
        " ('2026-11-09'::date, 20);"
    );

    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const ny = collectionsAgingTodaySql(clock.nowExpr);
      const utc = utcTodaySql(clock.nowExpr);
      assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
      assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " NY day");
      assert.equal(nyToday(clock.asOf), clock.ny, clock.name + " nyToday");

      const recNy = await db.query<{ n: number }>(
        "SELECT COUNT(*)::int as n FROM public.receipts_clock r WHERE " +
          sqlDate("r.rec_date") +
          " >= (" +
          ny +
          " - " +
          RECENT_RECEIPT_DAYS +
          ") AND r.rec_date = '" +
          RECEIPT_EDGE +
          "'::date"
      );
      const recUtc = await db.query<{ n: number }>(
        "SELECT COUNT(*)::int as n FROM public.receipts_clock r WHERE " +
          sqlDate("r.rec_date") +
          " >= (" +
          utc +
          " - " +
          RECENT_RECEIPT_DAYS +
          ") AND r.rec_date = '" +
          RECEIPT_EDGE +
          "'::date"
      );
      const recExpectNy = clock.ny === NY_TODAY ? 1 : 0;
      assert.equal(Number(recNy.rows[0].n), recExpectNy, clock.name + " NY receipt edge 2026-10-27");
      assert.equal(Number(recUtc.rows[0].n), 0, clock.name + " UTC already dropped 2026-10-27");

      const soNy = await db.query<{ age_days: number; aged_orders: number }>(
        "SELECT GREATEST(0, " +
          ny +
          " - so_date) as age_days," +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - so_date) >= 91 THEN 1 ELSE 0 END as aged_orders" +
          " FROM public.so_clock WHERE so_date = '" +
          SO_AGE_EDGE +
          "'::date"
      );
      const soUtc = await db.query<{ age_days: number; aged_orders: number }>(
        "SELECT GREATEST(0, " +
          utc +
          " - so_date) as age_days," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - so_date) >= 91 THEN 1 ELSE 0 END as aged_orders" +
          " FROM public.so_clock WHERE so_date = '" +
          SO_AGE_EDGE +
          "'::date"
      );
      const soExpectAge = clock.ny === NY_TODAY ? 90 : 91;
      const soExpectAged = clock.ny === NY_TODAY ? 0 : 1;
      assert.equal(Number(soNy.rows[0].age_days), soExpectAge, clock.name + " NY SO age");
      assert.equal(Number(soNy.rows[0].aged_orders), soExpectAged, clock.name + " NY SO aged >= 91");
      assert.equal(Number(soUtc.rows[0].age_days), 91, clock.name + " UTC SO age already 91");
      assert.equal(Number(soUtc.rows[0].aged_orders), 1, clock.name + " UTC SO already aged");

      const apNy = await db.query<{ overdue: number }>(
        "SELECT CASE WHEN due_date IS NOT NULL AND due_date < " +
          ny +
          " THEN 1 ELSE 0 END as overdue FROM public.ap_clock WHERE due_date = '" +
          AP_DUE_TODAY +
          "'::date"
      );
      const apUtc = await db.query<{ overdue: number }>(
        "SELECT CASE WHEN due_date IS NOT NULL AND due_date < " +
          utc +
          " THEN 1 ELSE 0 END as overdue FROM public.ap_clock WHERE due_date = '" +
          AP_DUE_TODAY +
          "'::date"
      );
      const apExpect = clock.ny > AP_DUE_TODAY ? 1 : 0;
      assert.equal(Number(apNy.rows[0].overdue), apExpect, clock.name + " NY AP due-today");
      assert.equal(Number(apUtc.rows[0].overdue), 1, clock.name + " UTC AP due-today already overdue");
      assert.equal(daysPastDueOnNyCalendar(AP_DUE_TODAY, clock.asOf), apExpect, clock.name + " JS days past due");
    }
  } finally {
    await db.close();
  }
});
