/**
 * Issue #626 items 1–3: unify NY_TODAY_SQL, text-date PGlite fixtures, and
 * leftover UTC CURRENT_DATE sites (AP Open, open orders, inventory, ops,
 * predictive cash, predictive sales).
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
  NY_TODAY_SQL,
  nyTodaySql,
} from "./collections/aging";
import { CRM_QUOTE_TODAY_SQL } from "./crm/quoteTruth";
import { DEMAND_WEEKS } from "./inventoryQuery";
import { warehouseDateSql } from "./openArOverdue";
import { AGED_OPEN_DAYS, RECENT_DEMAND_DAYS } from "./opsQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { nyCalendarIso } from "./years";

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";
const DUE_TODAY = "2026-11-10";
const AGE_30 = "2026-10-11";
const INV_LOWER = "2026-08-18";
const INV_UPPER = "2026-11-11";
const OPS_90 = "2026-08-12";
const OPS_AGED_13 = "2026-10-28";
const SALES_365 = "2025-11-10";
const SALES_45 = "2026-09-26";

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

const MOVED = [
  "app/api/ap/open/route.ts",
  "app/lib/loadApDrilldown.ts",
  "app/lib/loadOpenOrderDrilldown.ts",
  "app/api/open-orders/route.ts",
  "app/api/open-orders/backorders/route.ts",
  "app/lib/inventoryLib.ts",
  "app/lib/inventoryOverviewCore.ts",
  "app/lib/opsLib.ts",
  "app/lib/opsOverviewSlices.ts",
  "app/lib/opsWarehouseCore.ts",
  "app/lib/opsWarehouseSlices.ts",
  "app/lib/predictive/cash.ts",
  "app/lib/predictive/sales.ts",
];

function repoSrc(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function utcTodaySql(nowExpr: string) {
  return "(" + nowExpr + " AT TIME ZONE 'UTC')::date";
}

test("#626 NY_TODAY_SQL is canonical; old names are aliases", function () {
  assert.equal(NY_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
  assert.equal(nyTodaySql(), NY_TODAY_SQL);
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, NY_TODAY_SQL);
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, NY_TODAY_SQL);
  assert.equal(CRM_QUOTE_TODAY_SQL, NY_TODAY_SQL);
  assert.equal(collectionsAgingTodaySql(), NY_TODAY_SQL);
  assert.equal(collectionsAgingTodaySql(), nyTodaySql());

  const aging = repoSrc("app/lib/collections/aging.ts");
  const quote = repoSrc("app/lib/quoteDashboardStatus.ts");
  const crm = repoSrc("app/lib/crm/quoteTruth.ts");
  const years = repoSrc("app/lib/years.ts");
  assert.equal(years.indexOf("export const NY_TODAY_SQL") >= 0, true);
  assert.equal(years.indexOf("export function nyTodaySql") >= 0, true);
  assert.equal(aging.indexOf("export const COLLECTIONS_AGING_TODAY_SQL = NY_TODAY_SQL") >= 0, true);
  assert.equal(aging.indexOf("return nyTodaySql(nowExpr)") >= 0, true);
  assert.equal(quote.indexOf("export const QUOTE_DASHBOARD_TODAY_SQL = NY_TODAY_SQL") >= 0, true);
  assert.equal(crm.indexOf("export const CRM_QUOTE_TODAY_SQL = NY_TODAY_SQL") >= 0, true);
  assert.equal(quote.indexOf("exp_date < (now() AT TIME ZONE 'America/New_York')::date") >= 0, true);
});

test("#626 leftover SQL sites use NY today, not CURRENT_DATE; operators preserved", function () {
  for (let i = 0; i < MOVED.length; i++) {
    const src = repoSrc(MOVED[i]);
    assert.equal(src.indexOf("CURRENT_DATE"), -1, MOVED[i] + " leftover CURRENT_DATE");
    assert.equal(src.indexOf(NY_TODAY_SQL) >= 0, true, MOVED[i] + " missing NY_TODAY_SQL text");
    assert.equal(src.indexOf("${NY_TODAY_SQL}"), -1, MOVED[i] + " bound NY_TODAY_SQL");
    assert.equal(src.indexOf("${COLLECTIONS_AGING_TODAY_SQL}"), -1, MOVED[i] + " bound COLLECTIONS alias");
    assert.equal(/\bfunction nyToday\b/.test(src), false, MOVED[i] + " local nyToday");
    assert.equal(/\bfunction nyCalendarIso\b/.test(src), false, MOVED[i] + " local nyCalendarIso");
    assert.equal(/\bfunction daysPastDueOnNyCalendar\b/.test(src), false, MOVED[i] + " local daysPastDue");
  }

  const apOpen = repoSrc("app/api/ap/open/route.ts");
  const apDrill = repoSrc("app/lib/loadApDrilldown.ts");
  assert.equal(apOpen.indexOf("due_date < " + NY_TODAY_SQL) >= 0, true);
  assert.equal(apOpen.indexOf("due_date >= " + NY_TODAY_SQL) >= 0, true);
  assert.equal(apOpen.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - inv_date)") >= 0, true);
  assert.equal(apDrill.indexOf("due_date < " + NY_TODAY_SQL) >= 0, true);
  assert.equal(apDrill.indexOf("due_date >= " + NY_TODAY_SQL) >= 0, true);

  const orders = repoSrc("app/lib/loadOpenOrderDrilldown.ts");
  const openApi = repoSrc("app/api/open-orders/route.ts");
  const boApi = repoSrc("app/api/open-orders/backorders/route.ts");
  assert.equal(orders.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - ord_date) <= 30") >= 0, true);
  assert.equal(openApi.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - ord_date) <= 30") >= 0, true);
  assert.equal(boApi.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - ord_date) <= 30") >= 0, true);

  const inv = repoSrc("app/lib/inventoryLib.ts");
  const invCore = repoSrc("app/lib/inventoryOverviewCore.ts");
  assert.equal(inv.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - make_interval") >= 0, true);
  assert.equal(inv.indexOf("h.inv_date::date < (" + NY_TODAY_SQL + " + INTERVAL '1 day')") >= 0, true);
  assert.equal(invCore.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - make_interval") >= 0, true);
  assert.equal(invCore.indexOf("h.inv_date::date < (" + NY_TODAY_SQL + " + INTERVAL '1 day')") >= 0, true);

  const ops = repoSrc("app/lib/opsLib.ts");
  const opsSlices = repoSrc("app/lib/opsOverviewSlices.ts");
  const opsWh = repoSrc("app/lib/opsWarehouseCore.ts");
  const opsWhSlices = repoSrc("app/lib/opsWarehouseSlices.ts");
  assert.equal(ops.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - h.ord_date)") >= 0, true);
  assert.equal(opsSlices.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - ord_date)") >= 0, true);
  assert.equal(opsWh.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - make_interval") >= 0, true);
  assert.equal(opsWh.indexOf("h.inv_date::date < (" + NY_TODAY_SQL + " + INTERVAL '1 day')") >= 0, true);
  assert.equal(
    opsWhSlices.indexOf("HAVING GREATEST(0, " + NY_TODAY_SQL + " - MAX(h.ord_date)) >= ${AGED_OPEN_DAYS}") >= 0,
    true
  );

  const cash = repoSrc("app/lib/predictive/cash.ts");
  assert.equal(cash.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - inv_date) <= 30") >= 0, true);
  assert.equal(cash.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - inv_date) > 60") >= 0, true);
  assert.equal(cash.indexOf("GREATEST(0, " + NY_TODAY_SQL + " - inv_date) > 90") >= 0, true);

  const sales = repoSrc("app/lib/predictive/sales.ts");
  assert.equal(sales.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - 90)") >= 0, true);
  assert.equal(sales.indexOf("h.inv_date::date < (" + NY_TODAY_SQL + " - 90)") >= 0, true);
  assert.equal(sales.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - 180)") >= 0, true);
  assert.equal(sales.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - 365)") >= 0, true);
  assert.equal(sales.indexOf("h.inv_date::date >= (" + NY_TODAY_SQL + " - 45)") >= 0, true);

  const purchasing = repoSrc("app/lib/purchasingLib.ts");
  const exec = repoSrc("app/lib/executiveOverview.ts");
  assert.equal(purchasing.indexOf("CURRENT_DATE"), -1, "#621 purchasing receipts now NY today");
  assert.equal(exec.indexOf("CURRENT_DATE"), -1, "#621 executive overview now NY today");
  assert.equal(
    purchasing.indexOf(' >= (" + QUOTE_DASHBOARD_TODAY_SQL + " - ') >= 0,
    true,
    "#621 purchasing recent receipts use NY today"
  );
  assert.equal(exec.indexOf(NY_TODAY_SQL + " - (") >= 0, true, "#621 exec SO age uses NY today");
  assert.equal(exec.indexOf(") < " + NY_TODAY_SQL) >= 0, true, "#621 exec AP overdue uses NY today");
});

test("#626 PGlite fixtures that read warehouse dates stay text and use the parse CASE", function () {
  const lateness = repoSrc("app/lib/openArNyLateness.test.ts");
  assert.equal(lateness.indexOf("due_date text") >= 0, true);
  assert.equal(lateness.indexOf("due_date date,"), -1);
  assert.equal(lateness.indexOf("warehouseDateSql(") >= 0, true);
  assert.equal(lateness.indexOf("'11/10/2026'") >= 0, true);
  assert.equal(lateness.indexOf("'20261110'") >= 0, true);

  const follow = repoSrc("app/lib/collections/nyDayFollowup542.test.ts");
  assert.equal(follow.indexOf("inv_date text") >= 0, true);
  assert.equal(follow.indexOf("inv_date date,"), -1);
  assert.equal(follow.indexOf("warehouseDateSql(\"inv_date\")") >= 0, true);

  const aging = repoSrc("app/lib/collections/aging.test.ts");
  assert.equal(aging.indexOf("'11/10/2026'::text") >= 0, true);
  assert.equal(aging.indexOf("warehouseDateSql(\"due_raw\")") >= 0, true);
  assert.equal(aging.indexOf("'2026-11-10'::date"), -1);

  const context = repoSrc("app/lib/collections/contextCustomers.test.ts");
  assert.equal(context.indexOf("'20200101'::text") >= 0, true);
  assert.equal(context.indexOf("warehouseDateSql(\"inv_raw\")") >= 0, true);
});

test("JS nyCalendarIso / nyToday / daysPastDueOnNyCalendar agree at 19:30 / 23:30 / 00:30 ET", function () {
  for (let i = 0; i < CLOCKS.length; i++) {
    const clock = CLOCKS[i];
    assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
    assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " nyCalendarIso");
    assert.equal(nyToday(clock.asOf), clock.ny, clock.name + " nyToday");
    const dueDays = daysPastDueOnNyCalendar(DUE_TODAY, clock.asOf);
    assert.equal(dueDays, clock.ny > DUE_TODAY ? 1 : 0, clock.name + " due-today days");
    const age30 = daysPastDueOnNyCalendar(AGE_30, clock.asOf);
    assert.equal(age30, clock.ny === NY_TODAY ? 30 : 31, clock.name + " Oct 11 age");
  }
});

test("PGlite leftover CURRENT_DATE sites: AP, open orders, inventory, ops, predictive", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const dueParsed = warehouseDateSql("due_raw");
    const invParsed = warehouseDateSql("inv_raw");
    const ordParsed = warehouseDateSql("ord_raw");
    await db.exec(
      "CREATE TABLE public.ap_clock (due_raw text, inv_raw text, balance numeric NOT NULL);" +
        "INSERT INTO public.ap_clock (due_raw, inv_raw, balance) VALUES" +
        " ('11/10/2026', '10/11/2026', 75)," +
        " ('20261109', '20261011', 20);" +
        "CREATE TABLE public.so_clock (ord_raw text NOT NULL);" +
        "INSERT INTO public.so_clock (ord_raw) VALUES ('10/11/2026'), ('20261028');" +
        "CREATE TABLE public.inv_clock (inv_date text NOT NULL);" +
        "INSERT INTO public.inv_clock (inv_date) VALUES ('2026-08-18'), ('2026-11-11'), ('2026-08-12'), ('2025-11-10'), ('2026-09-26');"
    );

    assert.equal(DEMAND_WEEKS * 7, 84);
    assert.equal(RECENT_DEMAND_DAYS, 90);
    assert.equal(AGED_OPEN_DAYS, 14);

    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const ny = nyTodaySql(clock.nowExpr);
      const utc = utcTodaySql(clock.nowExpr);
      assert.equal(collectionsAgingTodaySql(clock.nowExpr), ny, clock.name + " alias");

      const ap = await db.query<{ ny_overdue: number; utc_overdue: number; ny_age: number; utc_age: number; ny_current_age: number; utc_current_age: number }>(
        "SELECT" +
          " CASE WHEN due_date IS NOT NULL AND due_date < " +
          ny +
          " THEN 1 ELSE 0 END as ny_overdue," +
          " CASE WHEN due_date IS NOT NULL AND due_date < " +
          utc +
          " THEN 1 ELSE 0 END as utc_overdue," +
          " GREATEST(0, " +
          ny +
          " - inv_date) as ny_age," +
          " GREATEST(0, " +
          utc +
          " - inv_date) as utc_age," +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - inv_date) <= 30 THEN 1 ELSE 0 END as ny_current_age," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - inv_date) <= 30 THEN 1 ELSE 0 END as utc_current_age" +
          " FROM (SELECT " +
          dueParsed +
          " as due_date, " +
          invParsed +
          " as inv_date FROM public.ap_clock) parsed" +
          " WHERE due_date = DATE '" +
          DUE_TODAY +
          "'"
      );
      const apExpectOverdue = clock.ny > DUE_TODAY ? 1 : 0;
      const apExpectAge = clock.ny === NY_TODAY ? 30 : 31;
      assert.equal(Number(ap.rows[0].ny_overdue), apExpectOverdue, clock.name + " NY AP due-today");
      assert.equal(Number(ap.rows[0].utc_overdue), 1, clock.name + " UTC AP due-today already overdue");
      assert.equal(Number(ap.rows[0].ny_age), apExpectAge, clock.name + " NY AP invoice age");
      assert.equal(Number(ap.rows[0].utc_age), 31, clock.name + " UTC AP invoice age already 31");
      assert.equal(Number(ap.rows[0].ny_current_age), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY AP 0-30");
      assert.equal(Number(ap.rows[0].utc_current_age), 0, clock.name + " UTC AP already 31-60");
      assert.equal(daysPastDueOnNyCalendar(DUE_TODAY, clock.asOf), apExpectOverdue, clock.name + " JS AP days");

      const so = await db.query<{ ny_age: number; utc_age: number; ny_bucket: string; utc_bucket: string; ny_aged: number; utc_aged: number }>(
        "SELECT" +
          " GREATEST(0, " +
          ny +
          " - ord_date) as ny_age," +
          " GREATEST(0, " +
          utc +
          " - ord_date) as utc_age," +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - ord_date) <= 30 THEN '0-30' ELSE '31-60' END as ny_bucket," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - ord_date) <= 30 THEN '0-30' ELSE '31-60' END as utc_bucket," +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - ord_date) >= " +
          AGED_OPEN_DAYS +
          " THEN 1 ELSE 0 END as ny_aged," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - ord_date) >= " +
          AGED_OPEN_DAYS +
          " THEN 1 ELSE 0 END as utc_aged" +
          " FROM (SELECT " +
          ordParsed +
          " as ord_date FROM public.so_clock) parsed" +
          " WHERE ord_date = DATE '" +
          AGE_30 +
          "'"
      );
      assert.equal(Number(so.rows[0].ny_age), apExpectAge, clock.name + " NY SO age");
      assert.equal(Number(so.rows[0].utc_age), 31, clock.name + " UTC SO age already 31");
      assert.equal(so.rows[0].ny_bucket, clock.ny === NY_TODAY ? "0-30" : "31-60", clock.name + " NY SO bucket");
      assert.equal(so.rows[0].utc_bucket, "31-60", clock.name + " UTC SO already 31-60");

      const so13 = await db.query<{ ny_aged: number; utc_aged: number }>(
        "SELECT" +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - ord_date) >= " +
          AGED_OPEN_DAYS +
          " THEN 1 ELSE 0 END as ny_aged," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - ord_date) >= " +
          AGED_OPEN_DAYS +
          " THEN 1 ELSE 0 END as utc_aged" +
          " FROM (SELECT " +
          ordParsed +
          " as ord_date FROM public.so_clock) parsed" +
          " WHERE ord_date = DATE '" +
          OPS_AGED_13 +
          "'"
      );
      assert.equal(Number(so13.rows[0].ny_aged), clock.ny === NY_TODAY ? 0 : 1, clock.name + " NY ops aged day 13");
      assert.equal(Number(so13.rows[0].utc_aged), 1, clock.name + " UTC ops treats day 13 as 14");

      const inv = await db.query<{
        ny_lower: number;
        utc_lower: number;
        ny_upper: number;
        utc_upper: number;
        ny_90: number;
        utc_90: number;
        ny_365: number;
        utc_365: number;
        ny_45: number;
        utc_45: number;
      }>(
        "SELECT" +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          INV_LOWER +
          "' AND inv_date::date >= (" +
          ny +
          " - make_interval(days => " +
          DEMAND_WEEKS * 7 +
          "))::date)::int as ny_lower," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          INV_LOWER +
          "' AND inv_date::date >= (" +
          utc +
          " - make_interval(days => " +
          DEMAND_WEEKS * 7 +
          "))::date)::int as utc_lower," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          INV_UPPER +
          "' AND inv_date::date < (" +
          ny +
          " + INTERVAL '1 day'))::int as ny_upper," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          INV_UPPER +
          "' AND inv_date::date < (" +
          utc +
          " + INTERVAL '1 day'))::int as utc_upper," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          OPS_90 +
          "' AND inv_date::date >= (" +
          ny +
          " - " +
          RECENT_DEMAND_DAYS +
          "))::int as ny_90," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          OPS_90 +
          "' AND inv_date::date >= (" +
          utc +
          " - " +
          RECENT_DEMAND_DAYS +
          "))::int as utc_90," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          SALES_365 +
          "' AND inv_date::date >= (" +
          ny +
          " - 365))::int as ny_365," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          SALES_365 +
          "' AND inv_date::date >= (" +
          utc +
          " - 365))::int as utc_365," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          SALES_45 +
          "' AND inv_date::date >= (" +
          ny +
          " - 45))::int as ny_45," +
          " COUNT(*) FILTER (WHERE inv_date::date = DATE '" +
          SALES_45 +
          "' AND inv_date::date >= (" +
          utc +
          " - 45))::int as utc_45" +
          " FROM public.inv_clock"
      );
      assert.equal(Number(inv.rows[0].ny_lower), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY inventory >= today-84");
      assert.equal(Number(inv.rows[0].utc_lower), 0, clock.name + " UTC already dropped Aug 18");
      assert.equal(Number(inv.rows[0].ny_upper), clock.ny === NY_TODAY ? 0 : 1, clock.name + " NY inventory < today+1");
      assert.equal(Number(inv.rows[0].utc_upper), 1, clock.name + " UTC includes Nov 11");
      assert.equal(Number(inv.rows[0].ny_90), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY ops >= today-90");
      assert.equal(Number(inv.rows[0].utc_90), 0, clock.name + " UTC already dropped Aug 12");
      assert.equal(Number(inv.rows[0].ny_365), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY sales >= today-365");
      assert.equal(Number(inv.rows[0].utc_365), 0, clock.name + " UTC already dropped 2025-11-10");
      assert.equal(Number(inv.rows[0].ny_45), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY sales >= today-45");
      assert.equal(Number(inv.rows[0].utc_45), 0, clock.name + " UTC already dropped Sep 26");

      const cash = await db.query<{ ny_91: number; utc_91: number }>(
        "SELECT" +
          " CASE WHEN GREATEST(0, " +
          ny +
          " - inv_date::date) > 90 THEN 1 ELSE 0 END as ny_91," +
          " CASE WHEN GREATEST(0, " +
          utc +
          " - inv_date::date) > 90 THEN 1 ELSE 0 END as utc_91" +
          " FROM public.inv_clock WHERE inv_date = '" +
          OPS_90 +
          "'"
      );
      assert.equal(Number(cash.rows[0].ny_91), clock.ny === NY_TODAY ? 0 : 1, clock.name + " NY cash > 90");
      assert.equal(Number(cash.rows[0].utc_91), 1, clock.name + " UTC cash already > 90");

      const last90 = await db.query<{ ny_in: number; utc_in: number }>(
        "SELECT" +
          " CASE WHEN inv_date::date >= (" +
          ny +
          " - 90) THEN 1 ELSE 0 END as ny_in," +
          " CASE WHEN inv_date::date >= (" +
          utc +
          " - 90) THEN 1 ELSE 0 END as utc_in" +
          " FROM public.inv_clock WHERE inv_date = '" +
          OPS_90 +
          "'"
      );
      assert.equal(Number(last90.rows[0].ny_in), clock.ny === NY_TODAY ? 1 : 0, clock.name + " NY last90");
      assert.equal(Number(last90.rows[0].utc_in), 0, clock.name + " UTC last90 already dropped");
    }
  } finally {
    await db.close();
  }
});
