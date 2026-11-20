/**
 * Issue #563: Open AR due-date lateness uses America/New_York today.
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
import { nyCalendarIso } from "./years";
import { OPEN_AR_OVERDUE_RULE, isOpenArOverdue, warehouseDateSql } from "./openArOverdue";
import { TENANT_SCOPE_MISMATCH } from "./tenantScopeQuery";

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";
const DUE_TODAY = "2026-11-10";
const DISC_AMT = 25;
const TAG_A = "yb";
const TAG_B = "other";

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

function dueBucketSql(todaySql: string) {
  return (
    "CASE" +
    " WHEN due_date IS NULL THEN 'Unknown'" +
    " WHEN due_date >= " +
    todaySql +
    " THEN 'Current'" +
    " WHEN (" +
    todaySql +
    " - due_date) <= 30 THEN '1-30'" +
    " WHEN (" +
    todaySql +
    " - due_date) <= 60 THEN '31-60'" +
    " WHEN (" +
    todaySql +
    " - due_date) <= 90 THEN '61-90'" +
    " WHEN (" +
    todaySql +
    " - due_date) <= 150 THEN '91-150'" +
    " ELSE '150+' END"
  );
}

function openArRowSql(nowExpr: string) {
  const ny = collectionsAgingTodaySql(nowExpr);
  const utc = utcTodaySql(nowExpr);
  const parsed =
    "(SELECT invoice_num, " +
    warehouseDateSql("due_date") +
    " as due_date, " +
    warehouseDateSql("disc_due_date") +
    " as disc_due_date, disc_amt FROM public.open_ar_lateness" +
    " WHERE TRIM(tenant_id::text) = ANY($1::text[])) parsed";
  return (
    "SELECT invoice_num," +
    " " +
    dueBucketSql(ny) +
    " as ny_due_bucket," +
    " " +
    dueBucketSql(utc) +
    " as utc_due_bucket," +
    " CASE WHEN due_date IS NOT NULL AND due_date < " +
    ny +
    " THEN 1 ELSE 0 END as ny_overdue," +
    " CASE WHEN due_date IS NOT NULL AND due_date < " +
    utc +
    " THEN 1 ELSE 0 END as utc_overdue," +
    " CASE WHEN disc_due_date IS NOT NULL AND disc_due_date >= " +
    ny +
    " THEN disc_amt ELSE 0 END as ny_disc," +
    " CASE WHEN disc_due_date IS NOT NULL AND disc_due_date >= " +
    utc +
    " THEN disc_amt ELSE 0 END as utc_disc," +
    " CASE WHEN due_date IS NULL THEN NULL ELSE (" +
    ny +
    " - due_date) END as ny_days," +
    " CASE WHEN due_date IS NULL THEN NULL ELSE (" +
    utc +
    " - due_date) END as utc_days" +
    " FROM " +
    parsed
  );
}

test("AR lateness reuses aging.ts NY helpers; no local copies", function () {
  const overdue = repoSrc("app/lib/openArOverdue.ts");
  const aging = repoSrc("app/lib/collections/aging.ts");
  assert.equal(/\bexport function nyToday\b/.test(aging), true);
  assert.equal(/\bexport function daysPastDueOnNyCalendar\b/.test(aging), true);
  assert.equal(aging.indexOf("export const COLLECTIONS_AGING_TODAY_SQL") >= 0, true);
  assert.equal(/\bfunction nyToday\b/.test(overdue), false);
  assert.equal(/\bfunction nyCalendarIso\b/.test(overdue), false);
  assert.equal(/\bfunction daysPastDueOnNyCalendar\b/.test(overdue), false);
  assert.equal(/\bfunction calendarIso\b/.test(overdue), false);
  assert.equal(overdue.indexOf('from "./collections/aging"') >= 0, true);
  assert.equal(OPEN_AR_OVERDUE_RULE, "due_date IS NOT NULL AND due_date < " + COLLECTIONS_AGING_TODAY_SQL);
});

test("#563 AR lateness SQL sites use NY today, not CURRENT_DATE", function () {
  const files = [
    "app/lib/openArOverdue.ts",
    "app/api/ar/open/route.ts",
    "app/lib/loadArDrilldown.ts",
    "app/lib/predictive/cash.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = repoSrc(files[i]);
    assert.equal(src.indexOf("due_date < " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true, files[i] + " missing NY overdue");
    assert.equal(src.indexOf("due_date < CURRENT_DATE") < 0, true, files[i] + " leftover UTC overdue");
    if (files[i] !== "app/lib/predictive/cash.ts") {
      assert.equal(src.indexOf("due_date >= " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true, files[i] + " missing NY Current bucket");
      assert.equal(src.indexOf("(" + COLLECTIONS_AGING_TODAY_SQL + " - due_date)") >= 0, true, files[i] + " missing NY due_bucket days");
      assert.equal(src.indexOf("due_date >= CURRENT_DATE") < 0, true, files[i] + " leftover UTC Current bucket");
      assert.equal(src.indexOf("CURRENT_DATE - due_date") < 0, true, files[i] + " leftover UTC due_bucket days");
    }
  }
});

test("JS isOpenArOverdue agrees with daysPastDueOnNyCalendar at 19:30 / 23:30 / 00:30 ET", function () {
  for (let i = 0; i < CLOCKS.length; i++) {
    const clock = CLOCKS[i];
    assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
    assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " NY day");
    assert.equal(nyToday(clock.asOf), clock.ny, clock.name + " nyToday");
    const days = daysPastDueOnNyCalendar(DUE_TODAY, clock.asOf);
    const overdue = isOpenArOverdue(DUE_TODAY, clock.asOf);
    const expectOverdue = clock.ny > DUE_TODAY;
    assert.equal(days, expectOverdue ? 1 : 0, clock.name + " days");
    assert.equal(overdue, expectOverdue, clock.name + " isOpenArOverdue ISO");
    assert.equal(isOpenArOverdue("20261110", clock.asOf), expectOverdue, clock.name + " YYYYMMDD");
    assert.equal(isOpenArOverdue("11-10-2026", clock.asOf), expectOverdue, clock.name + " MM-DD-YYYY");
    assert.equal(isOpenArOverdue(null, clock.asOf), false, clock.name + " null due");
  }
});

test("PGlite Open AR row: due-today is discount-eligible, not overdue, Current until NY midnight", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.open_ar_lateness (" +
        " tenant_id text NOT NULL," +
        " invoice_num text NOT NULL," +
        " due_date text," +
        " disc_due_date text," +
        " disc_amt numeric" +
        ");" +
        "INSERT INTO public.open_ar_lateness (tenant_id, invoice_num, due_date, disc_due_date, disc_amt) VALUES" +
        " ('" +
        TAG_A +
        "', 'INV-TODAY', '11/10/2026', '20261110', " +
        DISC_AMT +
        ")," +
        " ('" +
        TAG_B +
        "', 'INV-OTHER', '11-10-2026', '2026-11-10', 99);"
    );

    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const nySql = collectionsAgingTodaySql(clock.nowExpr);
      const ruleSql = "due_date IS NOT NULL AND due_date < " + nySql;
      assert.equal(ruleSql, OPEN_AR_OVERDUE_RULE.split("now()").join(clock.nowExpr));

      const rows = await db.query<{
        invoice_num: string;
        ny_due_bucket: string;
        utc_due_bucket: string;
        ny_overdue: number;
        utc_overdue: number;
        ny_disc: string;
        utc_disc: string;
        ny_days: number;
        utc_days: number;
      }>(openArRowSql(clock.nowExpr), [[TAG_A]]);
      assert.equal(rows.rows.length, 1, clock.name + " tenant scope");
      const row = rows.rows[0];
      const jsOverdue = isOpenArOverdue(DUE_TODAY, clock.asOf);
      const sqlOverdue = Number(row.ny_overdue) === 1;
      const expectOverdue = clock.ny > DUE_TODAY;

      assert.equal(sqlOverdue, jsOverdue, clock.name + " SQL/JS overdue agree");
      assert.equal(sqlOverdue, expectOverdue, clock.name + " NY overdue");
      assert.equal(Number(row.utc_overdue), 1, clock.name + " UTC CURRENT_DATE already overdue");
      assert.equal(row.utc_due_bucket, "1-30", clock.name + " UTC due_bucket");
      assert.equal(Number(row.utc_disc), 0, clock.name + " UTC discount dropped");
      assert.equal(Number(row.utc_days), 1, clock.name + " UTC days");

      if (expectOverdue) {
        assert.equal(row.ny_due_bucket, "1-30", clock.name + " NY due_bucket");
        assert.equal(Number(row.ny_disc), 0, clock.name + " NY discount");
        assert.equal(Number(row.ny_days), 1, clock.name + " NY days");
        assert.equal(jsOverdue, true, clock.name + " JS overdue");
      } else {
        assert.equal(row.ny_due_bucket, "Current", clock.name + " NY due_bucket");
        assert.equal(Number(row.ny_disc), DISC_AMT, clock.name + " NY discount eligible");
        assert.equal(Number(row.ny_days), 0, clock.name + " NY days");
        assert.equal(jsOverdue, false, clock.name + " JS not overdue");
        assert.equal(sqlOverdue, false, clock.name + " SQL not overdue");
      }
    }

    const at1930 = await db.query<{ ny_due_bucket: string; ny_overdue: number; ny_disc: string }>(
      openArRowSql(CLOCKS[0].nowExpr),
      [[TAG_A]]
    );
    assert.equal(at1930.rows[0].ny_due_bucket, "Current");
    assert.equal(Number(at1930.rows[0].ny_overdue), 0);
    assert.equal(Number(at1930.rows[0].ny_disc), DISC_AMT);
    assert.equal(isOpenArOverdue(DUE_TODAY, CLOCKS[0].asOf), false);

    const at0030 = await db.query<{ ny_due_bucket: string; ny_overdue: number; ny_days: number; ny_disc: string }>(
      openArRowSql(CLOCKS[2].nowExpr),
      [[TAG_A]]
    );
    assert.equal(Number(at0030.rows[0].ny_overdue), 1);
    assert.equal(Number(at0030.rows[0].ny_days), 1);
    assert.equal(at0030.rows[0].ny_due_bucket, "1-30");
    assert.equal(Number(at0030.rows[0].ny_disc), 0);
    assert.equal(isOpenArOverdue(DUE_TODAY, CLOCKS[2].asOf), true);
    assert.equal(daysPastDueOnNyCalendar(DUE_TODAY, CLOCKS[2].asOf), 1);

    const mismatch = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_lateness WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[TENANT_SCOPE_MISMATCH]]
    );
    assert.equal(Number(mismatch.rows[0].n), 0);

    const emptyTags = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_lateness WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[]]
    );
    assert.equal(Number(emptyTags.rows[0].n), 0);

    const other = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_lateness WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[TAG_B]]
    );
    const scoped = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_lateness WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[TAG_A]]
    );
    assert.equal(Number(other.rows[0].n), 1);
    assert.equal(Number(scoped.rows[0].n), 1);
  } finally {
    await db.close();
  }
});
