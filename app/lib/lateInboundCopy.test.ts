import assert from "node:assert/strict";
import { test } from "node:test";
import { COLLECTIONS_AGING_TODAY_SQL, collectionsAgingTodaySql, nyToday } from "./collections/aging";
import { lateInboundMetric } from "./executiveExceptions";
import {
  AGED_OPEN_DAYS,
  agedMissingDuePredicateSql,
  classifyLateOpenRow,
  lateOpenPredicateSql,
  pastDuePredicateSql,
} from "./purchasingQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { nyCalendarIso } from "./years";

/**
 * Issue #603: PGlite execution of #555 late predicates.
 *
 * Clocks (EST, UTC-5 after 2026 DST end):
 *   7:30 PM ET Nov 10 = 2026-11-11 00:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  11:30 PM ET Nov 10 = 2026-11-11 04:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  12:30 AM ET Nov 11 = 2026-11-11 05:30:00+00  (NY 2026-11-11, UTC 2026-11-11)
 */

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";
const DUE_TODAY = "2026-11-10";
const DAY_14 = "2026-10-27";
const DAY_13 = "2026-10-28";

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

function utcTodaySql(nowExpr: string) {
  return "(" + nowExpr + " AT TIME ZONE 'UTC')::date";
}

function pinSql(sql: string, todaySql: string) {
  return sql.split(QUOTE_DASHBOARD_TODAY_SQL).join(todaySql);
}

test("morning brief names past promise and age-only rows separately", function () {
  const metric = lateInboundMetric({
    overdueOpenPos: 377,
    pastPromisePos: 0,
    agedNoDuePos: 344,
    openPoCount: 900,
    openPoValue: 120000,
  });
  assert.equal(metric.indexOf("past promise") < 0, true);
  assert.equal(metric.indexOf("344 open POs aged 14+ days with no promise date") >= 0, true);
});

test("a confirmed miss stays past promise", function () {
  const metric = lateInboundMetric({
    overdueOpenPos: 12,
    pastPromisePos: 12,
    agedNoDuePos: 0,
    openPoCount: 40,
    openPoValue: 5000,
  });
  assert.equal(metric.indexOf("12 open POs past promise") >= 0, true);
  assert.equal(metric.indexOf("no promise date") < 0, true);
});

test("age fallback still requires a missing due date", function () {
  const past = pastDuePredicateSql("COALESCE(req, est)");
  const aged = agedMissingDuePredicateSql("COALESCE(req, est)", "po_date", 14);
  const either = lateOpenPredicateSql("COALESCE(req, est)", "po_date", 14);
  assert.equal(past, "(COALESCE(req, est)) < " + QUOTE_DASHBOARD_TODAY_SQL);
  assert.equal(aged.indexOf("IS NULL") >= 0, true);
  assert.equal(either.indexOf(past) >= 0, true);
  assert.equal(either.indexOf(aged) >= 0, true);
  assert.equal(lateOpenPredicateSql(null, "po_date", 14), "po_date <= (" + QUOTE_DASHBOARD_TODAY_SQL + " - 14)");
  assert.equal(past.indexOf("CURRENT_DATE"), -1);
  assert.equal(aged.indexOf("CURRENT_DATE"), -1);
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, COLLECTIONS_AGING_TODAY_SQL);
});

test("JS classifyLateOpenRow agrees with NY today at 19:30 / 23:30 / 00:30 ET", function () {
  const dueToday = { poNum: "P-DUE-TODAY", dueDate: DUE_TODAY, poDate: "2026-09-01", openValue: 5000 };
  const at14 = { poNum: "P-14", dueDate: null, poDate: DAY_14, openValue: 100 };
  const at13 = { poNum: "P-13", dueDate: null, poDate: DAY_13, openValue: 50 };
  const past = { poNum: "P-PAST", dueDate: "2026-11-09", poDate: "2026-09-01", openValue: 25 };
  const zero = { poNum: "P-ZERO", dueDate: "2026-10-01", poDate: "2026-09-01", openValue: 0 };

  for (let i = 0; i < CLOCKS.length; i++) {
    const clock = CLOCKS[i];
    assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
    assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " NY day");
    assert.equal(nyToday(clock.asOf), clock.ny, clock.name + " nyToday");
    const dueTodayKind = clock.ny > DUE_TODAY ? "past_promise" : null;
    const at13Kind = clock.ny > NY_TODAY ? "aged_no_due" : null;
    assert.equal(classifyLateOpenRow(dueToday, clock.asOf, AGED_OPEN_DAYS), dueTodayKind, clock.name + " due today");
    assert.equal(classifyLateOpenRow(at14, clock.asOf, AGED_OPEN_DAYS), "aged_no_due", clock.name + " day 14 inclusive");
    assert.equal(classifyLateOpenRow(at13, clock.asOf, AGED_OPEN_DAYS), at13Kind, clock.name + " day 13");
    assert.equal(classifyLateOpenRow(past, clock.asOf, AGED_OPEN_DAYS), "past_promise", clock.name + " past due");
    assert.equal(classifyLateOpenRow(zero, clock.asOf, AGED_OPEN_DAYS), null, clock.name + " $0 open");
  }
});

test("PGlite late predicates: past due, day-14 inclusive, classifyLateOpenRow, age_days", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.late_inbound_clock (" +
        " po_num text NOT NULL," +
        " due_date date," +
        " po_date date," +
        " open_amt numeric NOT NULL" +
        ");" +
        "INSERT INTO public.late_inbound_clock (po_num, due_date, po_date, open_amt) VALUES" +
        " ('P-DUE-TODAY', '" +
        DUE_TODAY +
        "'::date, '2026-09-01'::date, 5000)," +
        " ('P-14', NULL, '" +
        DAY_14 +
        "'::date, 100)," +
        " ('P-13', NULL, '" +
        DAY_13 +
        "'::date, 50)," +
        " ('P-PAST', '2026-11-09'::date, '2026-09-01'::date, 25)," +
        " ('P-ZERO', '2026-10-01'::date, '2026-09-01'::date, 0);"
    );

    const pastSrc = pastDuePredicateSql("due_date");
    const agedSrc = agedMissingDuePredicateSql("due_date", "po_date", 14);
    assert.equal(pastSrc.indexOf("CURRENT_DATE"), -1);
    assert.equal(agedSrc.indexOf("CURRENT_DATE"), -1);
    assert.equal(agedSrc.indexOf(" <= (" + QUOTE_DASHBOARD_TODAY_SQL + " - 14)") >= 0, true);

    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const ny = collectionsAgingTodaySql(clock.nowExpr);
      const utc = utcTodaySql(clock.nowExpr);
      const pastNy = pinSql(pastSrc, ny);
      const agedNy = pinSql(agedSrc, ny);
      const pastUtc = pinSql(pastSrc, utc);
      const agedUtc = pinSql(agedSrc, utc);
      const ageNy = "GREATEST(0, " + ny + " - po_date)";
      const ageUtc = "GREATEST(0, " + utc + " - po_date)";

      const rows = await db.query<{
        po_num: string;
        ny_past: number;
        utc_past: number;
        ny_aged: number;
        utc_aged: number;
        ny_age_days: number;
        utc_age_days: number;
        open_amt: string;
      }>(
        "SELECT po_num," +
          " CASE WHEN " +
          pastNy +
          " THEN 1 ELSE 0 END as ny_past," +
          " CASE WHEN " +
          pastUtc +
          " THEN 1 ELSE 0 END as utc_past," +
          " CASE WHEN " +
          agedNy +
          " THEN 1 ELSE 0 END as ny_aged," +
          " CASE WHEN " +
          agedUtc +
          " THEN 1 ELSE 0 END as utc_aged," +
          " " +
          ageNy +
          " as ny_age_days," +
          " " +
          ageUtc +
          " as utc_age_days," +
          " open_amt" +
          " FROM public.late_inbound_clock"
      );

      const byPo: Record<string, (typeof rows.rows)[0]> = {};
      for (let r = 0; r < rows.rows.length; r++) byPo[rows.rows[r].po_num] = rows.rows[r];

      const dueTodayKind = clock.ny > DUE_TODAY ? "past_promise" : null;
      const at13Kind = clock.ny > NY_TODAY ? "aged_no_due" : null;
      const jsDueToday = classifyLateOpenRow(
        { poNum: "P-DUE-TODAY", dueDate: DUE_TODAY, poDate: "2026-09-01", openValue: 5000 },
        clock.asOf,
        AGED_OPEN_DAYS
      );
      const js14 = classifyLateOpenRow(
        { poNum: "P-14", dueDate: null, poDate: DAY_14, openValue: 100 },
        clock.asOf,
        AGED_OPEN_DAYS
      );
      const js13 = classifyLateOpenRow(
        { poNum: "P-13", dueDate: null, poDate: DAY_13, openValue: 50 },
        clock.asOf,
        AGED_OPEN_DAYS
      );

      assert.equal(jsDueToday, dueTodayKind, clock.name + " JS due today");
      assert.equal(Number(byPo["P-DUE-TODAY"].ny_past), dueTodayKind ? 1 : 0, clock.name + " SQL due today");
      assert.equal(Number(byPo["P-DUE-TODAY"].utc_past), 1, clock.name + " UTC due today already past");
      assert.equal(Number(byPo["P-DUE-TODAY"].ny_aged), 0, clock.name + " due-today is not aged-no-due");

      assert.equal(js14, "aged_no_due", clock.name + " JS day 14 inclusive");
      assert.equal(Number(byPo["P-14"].ny_aged), 1, clock.name + " SQL day 14 inclusive");
      assert.equal(Number(byPo["P-14"].ny_past), 0, clock.name + " day 14 has no due date");
      assert.equal(Number(byPo["P-14"].utc_aged), 1, clock.name + " UTC day 14");

      assert.equal(js13, at13Kind, clock.name + " JS day 13");
      assert.equal(Number(byPo["P-13"].ny_aged), at13Kind ? 1 : 0, clock.name + " SQL day 13");
      assert.equal(Number(byPo["P-13"].utc_aged), 1, clock.name + " UTC treats day 13 as 14+");

      assert.equal(Number(byPo["P-PAST"].ny_past), 1, clock.name + " yesterday is past");
      assert.equal(Number(byPo["P-ZERO"].ny_past), 1, clock.name + " $0 still matches SQL past-due");
      assert.equal(
        classifyLateOpenRow({ poNum: "P-ZERO", dueDate: "2026-10-01", poDate: "2026-09-01", openValue: 0 }, clock.asOf, AGED_OPEN_DAYS),
        null,
        clock.name + " JS stillDue excludes $0"
      );

      const expectAgeToday = clock.ny === NY_TODAY ? 0 : 1;
      assert.equal(Number(byPo["P-DUE-TODAY"].ny_age_days), 70 + expectAgeToday, clock.name + " NY age_days from Sep 1");
      assert.equal(Number(byPo["P-DUE-TODAY"].utc_age_days), 71, clock.name + " UTC age_days from Sep 1 is already next day");
      assert.equal(Number(byPo["P-14"].ny_age_days), clock.ny === NY_TODAY ? 14 : 15, clock.name + " NY age_days day 14 PO");
      assert.equal(Number(byPo["P-13"].ny_age_days), clock.ny === NY_TODAY ? 13 : 14, clock.name + " NY age_days day 13 PO");
      assert.equal(Number(byPo["P-13"].utc_age_days), 14, clock.name + " UTC age_days day 13 PO is already 14");
    }

    const at2330 = CLOCKS[1];
    const at0030 = CLOCKS[2];
    assert.equal(classifyLateOpenRow({ dueDate: DUE_TODAY, poDate: "2026-09-01", openValue: 1 }, at2330.asOf, 14), null);
    assert.equal(classifyLateOpenRow({ dueDate: DUE_TODAY, poDate: "2026-09-01", openValue: 1 }, at0030.asOf, 14), "past_promise");
    assert.equal(classifyLateOpenRow({ dueDate: null, poDate: DAY_13, openValue: 1 }, at2330.asOf, 14), null);
    assert.equal(classifyLateOpenRow({ dueDate: null, poDate: DAY_13, openValue: 1 }, at0030.asOf, 14), "aged_no_due");
    assert.equal(classifyLateOpenRow({ dueDate: null, poDate: DAY_14, openValue: 1 }, at2330.asOf, 14), "aged_no_due");
  } finally {
    await db.close();
  }
});
