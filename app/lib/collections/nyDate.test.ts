/**
 * Issue #532: manager-strip PTP / follow-up counts, letter-PDF days, and
 * over-promise days use America/New_York today — not UTC CURRENT_DATE.
 *
 * Pinned clock: 2026-11-11 00:30:00+00 = 7:30 PM ET on Nov 10
 * (already Nov 11 in UTC).
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COLLECTIONS_AGING_TODAY_SQL,
  collectionsAgingDaysPastDueSql,
  collectionsAgingDaysSql,
  collectionsAgingTodaySql,
  daysPastDueOnNyCalendar,
} from "./aging";
import { isPromiseBroken, nyToday } from "./promiseModel";
import { openPtpFromPromises, overdueFollowUpsFromTasks } from "./managerStrip";
import { nyCalendarIso } from "../years";
import { TENANT_SCOPE_MISMATCH } from "../tenantScopeQuery";
import type { CollectionTask } from "./tasks";

const AFTER_7PM_ET = new Date("2026-11-11T00:30:00.000Z");
const NOW_EXPR = "'2026-11-11 00:30:00+00'::timestamptz";
const NY_TODAY = "2026-11-10";
const TENANT_A = "11111111-1111-1111-1111-111111111111";
const TENANT_B = "22222222-2222-2222-2222-222222222222";
const TAG_A = "yb";
const TAG_B = "other";

function repoSrc(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

function followUpTask(partial: Partial<CollectionTask>): CollectionTask {
  return {
    id: "cust:C1",
    customerKey: "C1",
    customerName: "Acme",
    balance: 100,
    overdueBalance: 80,
    invoiceCount: 1,
    overdueInvoiceCount: 1,
    agingBucket: "1-30",
    daysPastDue: 12,
    oldestDueDate: "2026-09-01",
    newestInvoiceDate: "2026-08-20",
    salesman: "Pat",
    branch: "DAL",
    status: "open",
    priority: "medium",
    followUpAt: null,
    owner: null,
    source: "ar-aging",
    ...partial,
  };
}

test("utcToday is renamed to nyToday; NY helpers stay canonical in aging.ts", function () {
  const promise = repoSrc("app/lib/collections/promiseModel.ts");
  assert.equal(/\bfunction utcToday\b/.test(promise), false);
  assert.equal(/\bexport function nyToday\b/.test(promise), false);
  assert.equal(/\bnyToday\b/.test(promise), true);
  const aging = repoSrc("app/lib/collections/aging.ts");
  assert.equal(/\bexport function nyToday\b/.test(aging), true);
  assert.equal(aging.indexOf("export const COLLECTIONS_AGING_TODAY_SQL") >= 0, true);
  assert.equal(aging.indexOf("export function daysPastDueOnNyCalendar") >= 0, true);
  assert.equal(aging.indexOf("export function collectionsAgingTodaySql") >= 0, true);
});

test("NY today SQL helper matches the inlined America/New_York expression", function () {
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, collectionsAgingTodaySql());
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
  assert.equal(collectionsAgingTodaySql(NOW_EXPR), "(" + NOW_EXPR + " AT TIME ZONE 'America/New_York')::date");
});

test("JS helpers after 7 PM ET keep due-today on the NY calendar, not UTC", function () {
  assert.equal(nyCalendarIso(AFTER_7PM_ET), NY_TODAY);
  assert.equal(nyToday(AFTER_7PM_ET), NY_TODAY);
  assert.equal(daysPastDueOnNyCalendar("2026-11-10", AFTER_7PM_ET), 0);
  assert.equal(daysPastDueOnNyCalendar("2026-11-09", AFTER_7PM_ET), 1);
  assert.equal(isPromiseBroken("open", "2026-11-10", nyToday(AFTER_7PM_ET)), false);
  assert.equal(isPromiseBroken("open", "2026-11-09", nyToday(AFTER_7PM_ET)), true);
  const ptp = openPtpFromPromises(
    [
      { status: "open", followUpAt: "2026-11-10", amount: 125 },
      { status: "open", followUpAt: "2026-11-09", amount: 40 },
    ],
    nyCalendarIso(AFTER_7PM_ET)
  );
  assert.equal(ptp.count, 1);
  assert.equal(ptp.amount, 125);
  const follow = overdueFollowUpsFromTasks(
    [
      followUpTask({ id: "cust:A", followUpAt: "2026-11-10", overdueBalance: 10 }),
      followUpTask({ id: "cust:B", followUpAt: "2026-11-09", overdueBalance: 25 }),
    ],
    nyCalendarIso(AFTER_7PM_ET)
  );
  assert.equal(follow.count, 1);
  assert.equal(follow.amount, 25);
});

test("manager-strip PTP/follow-up, letter-PDF, and over-promise SQL use NY today not CURRENT_DATE", function () {
  const strip = repoSrc("app/lib/collections/loadManagerStrip.ts");
  const letters = repoSrc("app/lib/collections/loadLetterInvoices.ts");
  const over = repoSrc("app/lib/collections/loadOverPromise.ts");
  assert.equal(strip.indexOf("follow_up_at >= " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(strip.indexOf("follow_up_at < " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(strip.indexOf("follow_up_at >= CURRENT_DATE") < 0, true);
  assert.equal(strip.indexOf("follow_up_at < CURRENT_DATE") < 0, true);
  assert.equal(letters.indexOf(COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(letters.indexOf("CURRENT_DATE") < 0, true);
  assert.equal(over.indexOf(COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(over.indexOf("CURRENT_DATE") < 0, true);
  assert.equal(strip.indexOf("${id}::uuid") >= 0, true);
  assert.equal(letters.indexOf("${tenantTags}::text[]") >= 0, true);
  assert.equal(letters.indexOf("${invoiceJson}::jsonb") >= 0, true);
  assert.equal(letters.indexOf("${invoiceKeyJson}::jsonb") >= 0, true);
  assert.equal(over.indexOf("${tenantTags}::text[]") >= 0, true);
  assert.equal(over.indexOf("${customerJson}::jsonb") >= 0, true);
});

test("PGlite NY clock after 7 PM ET: PTP due today is open, follow-up is due-today, letter/over-promise days are 0", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const nyToday = collectionsAgingTodaySql(NOW_EXPR);
    const utcTodaySql = "(" + NOW_EXPR + " AT TIME ZONE 'UTC')::date";
    await db.exec(
      "CREATE TABLE public.collection_promises (" +
        " tenant_id uuid NOT NULL," +
        " status text NOT NULL," +
        " follow_up_at date NOT NULL," +
        " amount numeric NOT NULL" +
        ");" +
        "CREATE TABLE public.collection_task_follow_ups (" +
        " tenant_id uuid NOT NULL," +
        " follow_up_at date NOT NULL" +
        ");" +
        "CREATE TABLE public.open_ar_fixture (" +
        " tenant_id text NOT NULL," +
        " invoice_num text," +
        " cust_num text," +
        " due_date text," +
        " balance text" +
        ");" +
        "INSERT INTO public.collection_promises (tenant_id, status, follow_up_at, amount) VALUES" +
        " ('" +
        TENANT_A +
        "'::uuid, 'open', '2026-11-10'::date, 125)," +
        " ('" +
        TENANT_A +
        "'::uuid, 'open', '2026-11-09'::date, 40)," +
        " ('" +
        TENANT_B +
        "'::uuid, 'open', '2026-11-10'::date, 999);" +
        "INSERT INTO public.collection_task_follow_ups (tenant_id, follow_up_at) VALUES" +
        " ('" +
        TENANT_A +
        "'::uuid, '2026-11-10'::date)," +
        " ('" +
        TENANT_A +
        "'::uuid, '2026-11-09'::date)," +
        " ('" +
        TENANT_B +
        "'::uuid, '2026-11-09'::date);" +
        "INSERT INTO public.open_ar_fixture (tenant_id, invoice_num, cust_num, due_date, balance) VALUES" +
        " ('" +
        TAG_A +
        "', 'INV-TODAY', 'C1', '2026-11-10', '200.00')," +
        " ('" +
        TAG_A +
        "', 'INV-YDAY', 'C1', '2026-11-09', '50.00')," +
        " ('" +
        TAG_B +
        "', 'INV-OTHER', 'C9', '2026-11-10', '800.00');"
    );

    const ptp = await db.query<{ open_count: number; open_amount: string; broken_count: number }>(
      "SELECT" +
        " COALESCE(SUM(CASE WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at >= " +
        nyToday +
        " THEN 1 ELSE 0 END), 0)::int as open_count," +
        " COALESCE(SUM(CASE WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at >= " +
        nyToday +
        " THEN amount ELSE 0 END), 0) as open_amount," +
        " COALESCE(SUM(CASE WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at < " +
        nyToday +
        " THEN 1 ELSE 0 END), 0)::int as broken_count" +
        " FROM public.collection_promises" +
        " WHERE tenant_id = $1::uuid",
      [TENANT_A]
    );
    assert.equal(Number(ptp.rows[0].open_count), 1);
    assert.equal(Number(ptp.rows[0].open_amount), 125);
    assert.equal(Number(ptp.rows[0].broken_count), 1);

    const utcPtp = await db.query<{ open_count: number }>(
      "SELECT COALESCE(SUM(CASE WHEN LOWER(COALESCE(status, '')) = 'open' AND follow_up_at >= " +
        utcTodaySql +
        " THEN 1 ELSE 0 END), 0)::int as open_count" +
        " FROM public.collection_promises WHERE tenant_id = $1::uuid",
      [TENANT_A]
    );
    assert.equal(Number(utcPtp.rows[0].open_count), 0, "UTC CURRENT_DATE would drop the due-today PTP");

    const follow = await db.query<{ past_due: number; due_today: number }>(
      "SELECT" +
        " COALESCE(SUM(CASE WHEN follow_up_at < " +
        nyToday +
        " THEN 1 ELSE 0 END), 0)::int as past_due," +
        " COALESCE(SUM(CASE WHEN follow_up_at = " +
        nyToday +
        " THEN 1 ELSE 0 END), 0)::int as due_today" +
        " FROM public.collection_task_follow_ups" +
        " WHERE tenant_id = $1::uuid",
      [TENANT_A]
    );
    assert.equal(Number(follow.rows[0].past_due), 1);
    assert.equal(Number(follow.rows[0].due_today), 1);

    const utcFollow = await db.query<{ past_due: number }>(
      "SELECT COALESCE(SUM(CASE WHEN follow_up_at < " +
        utcTodaySql +
        " THEN 1 ELSE 0 END), 0)::int as past_due" +
        " FROM public.collection_task_follow_ups WHERE tenant_id = $1::uuid",
      [TENANT_A]
    );
    assert.equal(Number(utcFollow.rows[0].past_due), 2, "UTC CURRENT_DATE would mark due-today as past-due");

    const letterDaysSql =
      "CASE" +
      " WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN 0" +
      " WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}'" +
      " AND TRIM(ar.due_date)::timestamp::date < " +
      nyToday +
      " THEN (" +
      nyToday +
      " - TRIM(ar.due_date)::timestamp::date)" +
      " ELSE 0 END";
    const overDaysSql =
      "CASE" +
      " WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN 0" +
      " WHEN TRIM(ar.due_date) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}'" +
      " THEN GREATEST(0, " +
      collectionsAgingDaysSql("TRIM(ar.due_date)::timestamp::date", NOW_EXPR) +
      ")" +
      " ELSE 0 END";
    const days = await db.query<{
      invoice_num: string;
      utc_days: number;
      letter_days: number;
      over_days: number;
      ny_signed: number | null;
    }>(
      "SELECT invoice_num," +
        " CASE WHEN NULLIF(TRIM(ar.due_date), '') IS NULL THEN NULL ELSE (" +
        utcTodaySql +
        " - TRIM(ar.due_date)::timestamp::date) END as utc_days," +
        " " +
        letterDaysSql +
        " as letter_days," +
        " " +
        overDaysSql +
        " as over_days," +
        " " +
        collectionsAgingDaysPastDueSql("TRIM(ar.due_date)::timestamp::date", NOW_EXPR) +
        " as ny_signed" +
        " FROM public.open_ar_fixture ar" +
        " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])",
      [[TAG_A]]
    );
    const byNum: Record<string, (typeof days.rows)[number]> = {};
    for (let i = 0; i < days.rows.length; i++) byNum[days.rows[i].invoice_num] = days.rows[i];
    assert.equal(Number(byNum["INV-TODAY"].utc_days), 1);
    assert.equal(Number(byNum["INV-TODAY"].letter_days), 0);
    assert.equal(Number(byNum["INV-TODAY"].over_days), 0);
    assert.equal(Number(byNum["INV-TODAY"].ny_signed), 0);
    assert.equal(Number(byNum["INV-YDAY"].letter_days), 1);
    assert.equal(Number(byNum["INV-YDAY"].over_days), 1);

    const mismatch = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_fixture ar" +
        " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])",
      [[TENANT_SCOPE_MISMATCH]]
    );
    assert.equal(Number(mismatch.rows[0].n), 0);

    const emptyTags = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_fixture ar" +
        " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])",
      [[]]
    );
    assert.equal(Number(emptyTags.rows[0].n), 0);

    const otherTenant = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises WHERE tenant_id = $1::uuid",
      [TENANT_B]
    );
    const scoped = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises WHERE tenant_id = $1::uuid AND follow_up_at >= " +
        nyToday,
      [TENANT_A]
    );
    assert.equal(Number(otherTenant.rows[0].n), 1);
    assert.equal(Number(scoped.rows[0].n), 1);

    const otherTag = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_fixture ar" +
        " WHERE TRIM(ar.tenant_id::text) = ANY($1::text[])",
      [[TAG_B]]
    );
    assert.equal(Number(otherTag.rows[0].n), 1);
  } finally {
    await db.close();
  }
});
