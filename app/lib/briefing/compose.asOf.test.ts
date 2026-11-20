/**
 * Issue #612 leftover from #453: Morning Brief asOf fallback uses
 * America/New_York today, not UTC toISOString().slice(0, 10).
 *
 * Clocks (EST, UTC-5 after 2026 DST end):
 *   7:30 PM ET Nov 10 = 2026-11-11 00:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  11:30 PM ET Nov 10 = 2026-11-11 04:30:00+00  (NY 2026-11-10, UTC 2026-11-11)
 *  12:30 AM ET Nov 11 = 2026-11-11 05:30:00+00  (NY 2026-11-11, UTC 2026-11-11)
 *
 * Tuesday 2026-11-10 this week is Sun–Tue vs prior Sun–Tue; UTC already
 * treats it as Wednesday (Sun–Wed vs prior Sun–Wed). Last full week is
 * Nov 1–7 on both calendars until NY midnight.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { collectionsAgingTodaySql, nyCalendarIso, nyToday } from "../collections/aging";
import { formatDate } from "../format/display";
import { executiveWindows, weekSalesWindows } from "../years";

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";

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

const TUE_NY_WEEKS = {
  thisWeekStart: "2026-11-08",
  thisWeekEnd: "2026-11-10",
  lastWeekToDateStart: "2026-11-01",
  lastWeekToDateEnd: "2026-11-03",
  lastWeekStart: "2026-11-01",
  lastWeekEnd: "2026-11-07",
};

const WED_UTC_WEEKS = {
  thisWeekStart: "2026-11-08",
  thisWeekEnd: "2026-11-11",
  lastWeekToDateStart: "2026-11-01",
  lastWeekToDateEnd: "2026-11-04",
  lastWeekStart: "2026-11-01",
  lastWeekEnd: "2026-11-07",
};

function repoSrc(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function utcTodaySql(nowExpr: string) {
  return "(" + nowExpr + " AT TIME ZONE 'UTC')::date";
}

function utcFallbackAsOf(now: Date) {
  return now.toISOString().slice(0, 10);
}

function periodsFromAsOf(asOf: string) {
  const weeks = weekSalesWindows(asOf);
  return {
    asOf: asOf,
    thisWeek: weeks.thisWeekStart + "–" + weeks.thisWeekEnd,
    lastWeekToDate: weeks.lastWeekToDateStart + "–" + weeks.lastWeekToDateEnd,
    lastFullWeek: weeks.lastWeekStart + "–" + weeks.lastWeekEnd,
    weeks: weeks,
  };
}

test("Morning Brief asOf fallback uses aging.ts nyCalendarIso, not UTC slice", function () {
  const compose = repoSrc("app/lib/briefing/compose.ts");
  const aging = repoSrc("app/lib/collections/aging.ts");
  assert.equal(/\bexport function nyToday\b/.test(aging), true);
  assert.equal(aging.indexOf("export { nyCalendarIso }") >= 0, true);
  assert.equal(compose.indexOf('from "../collections/aging"') >= 0, true);
  assert.equal(compose.indexOf("nyCalendarIso()") >= 0, true);
  assert.equal(compose.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(/\bfunction nyCalendarIso\b/.test(compose), false);
  assert.equal(/\bfunction nyToday\b/.test(compose), false);
  assert.equal(compose.indexOf("new Date().toISOString()") < 0, true);

  const run = repoSrc("app/lib/briefing/run.ts");
  const settings = repoSrc("app/lib/briefing/settings.ts");
  const custom = repoSrc("app/lib/briefing/customBriefShared.ts");
  assert.equal(run.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(settings.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(custom.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(custom.indexOf('CUSTOM_BRIEF_TIMEZONE = "America/New_York"') >= 0, true);
  assert.equal(settings.indexOf("timeZone: tz") >= 0, true);
});

test("fallback asOf and week periods: 19:30 / 23:30 / 00:30 ET, main UTC vs PR NY", function () {
  for (let i = 0; i < CLOCKS.length; i++) {
    const clock = CLOCKS[i];
    assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
    assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " nyCalendarIso");
    assert.equal(nyToday(clock.asOf), clock.ny, clock.name + " nyToday");

    const mainAsOf = utcFallbackAsOf(clock.asOf);
    const prAsOf = nyCalendarIso(clock.asOf);
    assert.equal(mainAsOf, UTC_DAY, clock.name + " main fallback (UTC slice)");
    assert.equal(prAsOf, clock.ny, clock.name + " PR fallback (NY)");

    const mainPeriods = periodsFromAsOf(mainAsOf);
    const prPeriods = periodsFromAsOf(prAsOf);
    const snap = executiveWindows(null, null, clock.asOf);
    assert.equal(snap.asOf, clock.ny, clock.name + " snapshot windows.asOf already NY");
    assert.deepEqual(weekSalesWindows(snap.asOf), prPeriods.weeks, clock.name + " snapshot weeks follow NY asOf");

    const stillNyEvening = clock.ny === NY_TODAY;
    if (stillNyEvening) {
      assert.notEqual(mainAsOf, prAsOf, clock.name + " evening ET: UTC already next day");
      assert.deepEqual(prPeriods.weeks, TUE_NY_WEEKS, clock.name + " PR this week Sun–Tue");
      assert.deepEqual(mainPeriods.weeks, WED_UTC_WEEKS, clock.name + " main this week Sun–Wed");
      assert.equal(prPeriods.thisWeek, "2026-11-08–2026-11-10");
      assert.equal(prPeriods.lastWeekToDate, "2026-11-01–2026-11-03");
      assert.equal(prPeriods.lastFullWeek, "2026-11-01–2026-11-07");
      assert.equal(mainPeriods.thisWeek, "2026-11-08–2026-11-11");
      assert.equal(mainPeriods.lastWeekToDate, "2026-11-01–2026-11-04");
      assert.equal(formatDate(prAsOf), "Nov 10, 2026", clock.name + " PR subject stamp");
      assert.equal(formatDate(mainAsOf), "Nov 11, 2026", clock.name + " main subject stamp");
    } else {
      assert.equal(mainAsOf, prAsOf, clock.name + " after NY midnight both calendars agree");
      assert.deepEqual(prPeriods.weeks, WED_UTC_WEEKS, clock.name + " both this week Sun–Wed");
      assert.equal(formatDate(prAsOf), "Nov 11, 2026", clock.name + " subject stamp");
    }

    assert.equal(snap.thisWeekStart, prPeriods.weeks.thisWeekStart);
    assert.equal(snap.thisWeekEnd, prPeriods.weeks.thisWeekEnd);
    assert.equal(snap.lastWeekToDateStart, prPeriods.weeks.lastWeekToDateStart);
    assert.equal(snap.lastWeekToDateEnd, prPeriods.weeks.lastWeekToDateEnd);
    assert.equal(snap.lastWeekStart, prPeriods.weeks.lastWeekStart);
    assert.equal(snap.lastWeekEnd, prPeriods.weeks.lastWeekEnd);
  }
});

test("PGlite: NY today vs UTC today at 19:30 / 23:30 / 00:30 ET", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const ny = collectionsAgingTodaySql(clock.nowExpr);
      const utc = utcTodaySql(clock.nowExpr);
      const rows = await db.query<{ ny: string; utc: string }>(
        "SELECT " + ny + "::text as ny, " + utc + "::text as utc"
      );
      assert.equal(rows.rows[0].ny, clock.ny, clock.name + " SQL NY day");
      assert.equal(rows.rows[0].utc, UTC_DAY, clock.name + " SQL UTC day");
      assert.equal(nyCalendarIso(clock.asOf), rows.rows[0].ny, clock.name + " JS matches SQL NY");
      assert.equal(utcFallbackAsOf(clock.asOf), rows.rows[0].utc, clock.name + " JS UTC slice matches SQL UTC");
    }
  } finally {
    await db.close();
  }
});
