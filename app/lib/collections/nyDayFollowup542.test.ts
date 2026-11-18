/**
 * Issue #542: leftover UTC-day sites use America/New_York today.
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
  collectionsAgingDueIso,
  collectionsAgingTodaySql,
  letterAsOfIso,
  nyToday,
} from "./aging";
import { localIsoDate as collectionsLocalIsoDate } from "./followUp";
import { letterBlastPdfFilename } from "./letterBlast";
import { letterPdfFilename } from "./letterPdf";
import { resolveLetterType } from "./letterTypes";
import { localIsoDate as crmLocalIsoDate } from "../crm/fieldPath";
import { compactQuotesForAsk } from "../crm/askMike";
import { emptyOpenOpportunitiesDash } from "../crm/opportunitiesDash";
import { todayYmd } from "../predictive/crmPredict";
import { TENANT_SCOPE_MISMATCH } from "../tenantScopeQuery";

const AFTER_7PM_ET = new Date("2026-11-11T00:30:00.000Z");
const NOW_EXPR = "'2026-11-11 00:30:00+00'::timestamptz";
const NY_TODAY = "2026-11-10";
const UTC_TODAY = "2026-11-11";
const TENANT_A = "11111111-1111-1111-1111-111111111111";
const TENANT_B = "22222222-2222-2222-2222-222222222222";

function repoSrc(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test("canonical NY helpers live in aging.ts; promiseModel re-exports nyToday", function () {
  const aging = repoSrc("app/lib/collections/aging.ts");
  const promise = repoSrc("app/lib/collections/promiseModel.ts");
  const follow = repoSrc("app/lib/collections/followUp.ts");
  const crm = repoSrc("app/lib/crm/fieldPath.ts");
  assert.equal(/\bexport function nyToday\b/.test(aging), true);
  assert.equal(/\bexport function daysPastDueOnNyCalendar\b/.test(aging), true);
  assert.equal(aging.indexOf("export { nyCalendarIso }") >= 0, true);
  assert.equal(/\bexport function nyToday\b/.test(promise), false);
  assert.equal(/\bnyToday\b/.test(promise), true);
  assert.equal(follow.indexOf('from "./aging"') >= 0, true);
  assert.equal(crm.indexOf("nyToday") >= 0, true);
  assert.equal(COLLECTIONS_AGING_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
});

test("7:30 PM ET JS sites return the NY date, not the UTC date", function () {
  assert.equal(AFTER_7PM_ET.toISOString().slice(0, 10), UTC_TODAY);
  assert.equal(nyToday(AFTER_7PM_ET), NY_TODAY);
  assert.equal(collectionsAgingDueIso(AFTER_7PM_ET), NY_TODAY);
  assert.equal(collectionsAgingDueIso("2026-11-10"), NY_TODAY);
  assert.equal(letterAsOfIso(null, AFTER_7PM_ET), NY_TODAY);
  assert.equal(letterAsOfIso("", AFTER_7PM_ET), NY_TODAY);
  assert.equal(letterAsOfIso("2026-09-16", AFTER_7PM_ET), "2026-09-16");
  const type = resolveLetterType("past-due")!;
  assert.equal(letterPdfFilename(type, undefined, AFTER_7PM_ET), "collections-past-due-" + NY_TODAY + ".pdf");
  assert.notEqual(letterPdfFilename(type, undefined, AFTER_7PM_ET), "collections-past-due-" + UTC_TODAY + ".pdf");
  assert.equal(
    letterBlastPdfFilename({ key: "past-due", customerId: "C1", now: AFTER_7PM_ET }),
    "collections-past-due-C1-" + NY_TODAY + ".pdf"
  );
  assert.equal(collectionsLocalIsoDate(AFTER_7PM_ET), NY_TODAY);
  assert.equal(crmLocalIsoDate(AFTER_7PM_ET), NY_TODAY);
  assert.equal(emptyOpenOpportunitiesDash(AFTER_7PM_ET).asOf, NY_TODAY);
  assert.equal(todayYmd(AFTER_7PM_ET), NY_TODAY);
  const quotes = compactQuotesForAsk(
    [{ id: "q1", quoteNumber: "Q-1", amount: 80, validUntil: NY_TODAY, status: "open" }],
    AFTER_7PM_ET
  );
  assert.equal(quotes.expiringSoon, 1);
  assert.equal(NY_TODAY < UTC_TODAY, true, "UTC as-of would treat an NY-today quote as already expired");
});

test("#542 leftover SQL sites use NY today, not CURRENT_DATE / UTC slice", function () {
  const pause = repoSrc("app/lib/collections/chasePauseStore.ts");
  const letters = repoSrc("app/lib/collections/letterPdf.ts");
  const blast = repoSrc("app/lib/collections/letterBlast.ts");
  const mail = repoSrc("app/lib/collections/letterBlastMail.ts");
  const pdfRoute = repoSrc("app/api/collections/letters/pdf/route.ts");
  const follow = repoSrc("app/lib/collections/followUp.ts");
  const aging = repoSrc("app/lib/collections/aging.ts");
  const arOpen = repoSrc("app/api/ar/open/route.ts");
  const drill = repoSrc("app/lib/loadArDrilldown.ts");
  const overdue = repoSrc("app/lib/openArOverdue.ts");
  const crmField = repoSrc("app/lib/crm/fieldPath.ts");
  const crmAsk = repoSrc("app/lib/crm/askMike.ts");
  const crmHome = repoSrc("app/crm/page.tsx");
  const crmOpps = repoSrc("app/crm/opportunities/page.tsx");
  const predict = repoSrc("app/lib/predictive/crmPredict.ts");

  assert.equal(pause.indexOf("follow_up_at >= " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(pause.indexOf("follow_up_at >= CURRENT_DATE") < 0, true);
  assert.equal(pause.indexOf("${tenantId}::uuid") >= 0, true);
  assert.equal(pause.indexOf("${invoiceJson}::jsonb") >= 0, true);
  assert.equal(letters.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(blast.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(mail.indexOf("letterAsOfIso") >= 0, true);
  assert.equal(mail.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(pdfRoute.indexOf("letterAsOfIso") >= 0, true);
  assert.equal(pdfRoute.indexOf("toISOString().slice(0, 10)") < 0, true);
  assert.equal(follow.indexOf("nyToday") >= 0, true);
  assert.equal(follow.indexOf("getFullYear()") < 0, true);
  assert.equal(aging.indexOf("return nyCalendarIso(dueDate)") >= 0, true);
  assert.equal(arOpen.indexOf("GREATEST(0, " + COLLECTIONS_AGING_TODAY_SQL + " - inv_date)") >= 0, true);
  assert.equal(arOpen.indexOf("disc_due_date >= " + COLLECTIONS_AGING_TODAY_SQL) >= 0, true);
  assert.equal(arOpen.indexOf("GREATEST(0, CURRENT_DATE - inv_date)") < 0, true);
  assert.equal(drill.indexOf("GREATEST(0, " + COLLECTIONS_AGING_TODAY_SQL + " - inv_date)") >= 0, true);
  assert.equal(drill.indexOf("GREATEST(0, CURRENT_DATE - inv_date)") < 0, true);
  assert.equal(overdue.indexOf("GREATEST(0, " + COLLECTIONS_AGING_TODAY_SQL + " - inv_date)") >= 0, true);
  assert.equal(overdue.indexOf("due_date < CURRENT_DATE") >= 0, true);
  assert.equal(crmField.indexOf("return nyToday(now)") >= 0, true);
  assert.equal(crmAsk.indexOf("nyToday") >= 0, true);
  assert.equal(crmHome.indexOf("nyToday()") >= 0, true);
  assert.equal(crmOpps.indexOf("nyToday()") >= 0, true);
  assert.equal(predict.indexOf("nyToday") >= 0, true);
});

test("PGlite 7:30 PM ET: chase-pause open PTP and AR invoice-age / discount use NY today", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const nyTodaySql = collectionsAgingTodaySql(NOW_EXPR);
    const utcTodaySql = "(" + NOW_EXPR + " AT TIME ZONE 'UTC')::date";
    await db.exec(
      "CREATE TABLE public.collection_promises (" +
        " tenant_id uuid NOT NULL," +
        " status text NOT NULL," +
        " follow_up_at date NOT NULL," +
        " customer_id text," +
        " invoice_num text," +
        " invoice_ids jsonb" +
        ");" +
        "CREATE TABLE public.open_ar_age (" +
        " tenant_id text NOT NULL," +
        " inv_date date," +
        " disc_due_date date," +
        " disc_amt numeric" +
        ");" +
        "INSERT INTO public.collection_promises (tenant_id, status, follow_up_at, customer_id, invoice_num, invoice_ids) VALUES" +
        " ('" +
        TENANT_A +
        "'::uuid, 'open', '2026-11-10'::date, 'C1', 'INV-TODAY', '[]'::jsonb)," +
        " ('" +
        TENANT_A +
        "'::uuid, 'open', '2026-11-09'::date, 'C1', 'INV-YDAY', '[]'::jsonb)," +
        " ('" +
        TENANT_B +
        "'::uuid, 'open', '2026-11-10'::date, 'C9', 'INV-OTHER', '[]'::jsonb);" +
        "INSERT INTO public.open_ar_age (tenant_id, inv_date, disc_due_date, disc_amt) VALUES" +
        " ('yb', '2026-10-11'::date, '2026-11-10'::date, 25)," +
        " ('other', '2026-10-11'::date, '2026-11-10'::date, 99);"
    );

    const pause = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises" +
        " WHERE tenant_id = $1::uuid" +
        " AND status = 'open'" +
        " AND follow_up_at >= " +
        nyTodaySql +
        " AND ($2::text IS NULL OR customer_id = $2)" +
        " AND (" +
        " $3::text IS NULL" +
        " OR invoice_num = $3" +
        " OR invoice_ids @> $4::jsonb" +
        " )",
      [TENANT_A, "C1", "INV-TODAY", JSON.stringify(["INV-TODAY"])]
    );
    assert.equal(Number(pause.rows[0].n), 1);

    const utcPause = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises" +
        " WHERE tenant_id = $1::uuid AND status = 'open' AND follow_up_at >= " +
        utcTodaySql,
      [TENANT_A]
    );
    assert.equal(Number(utcPause.rows[0].n), 0, "UTC CURRENT_DATE would drop the due-today open PTP");

    const age = await db.query<{ ny_age: number; utc_age: number; ny_bucket: string; utc_bucket: string; ny_disc: string; utc_disc: string }>(
      "SELECT" +
        " GREATEST(0, " +
        nyTodaySql +
        " - inv_date) as ny_age," +
        " GREATEST(0, " +
        utcTodaySql +
        " - inv_date) as utc_age," +
        " CASE WHEN GREATEST(0, " +
        nyTodaySql +
        " - inv_date) <= 30 THEN '0-30' ELSE '31-60' END as ny_bucket," +
        " CASE WHEN GREATEST(0, " +
        utcTodaySql +
        " - inv_date) <= 30 THEN '0-30' ELSE '31-60' END as utc_bucket," +
        " CASE WHEN disc_due_date IS NOT NULL AND disc_due_date >= " +
        nyTodaySql +
        " THEN disc_amt ELSE 0 END as ny_disc," +
        " CASE WHEN disc_due_date IS NOT NULL AND disc_due_date >= " +
        utcTodaySql +
        " THEN disc_amt ELSE 0 END as utc_disc" +
        " FROM public.open_ar_age" +
        " WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [["yb"]]
    );
    assert.equal(Number(age.rows[0].utc_age), 31);
    assert.equal(Number(age.rows[0].ny_age), 30);
    assert.equal(age.rows[0].utc_bucket, "31-60");
    assert.equal(age.rows[0].ny_bucket, "0-30");
    assert.equal(Number(age.rows[0].utc_disc), 0, "UTC CURRENT_DATE would drop a discount due NY today");
    assert.equal(Number(age.rows[0].ny_disc), 25);

    const mismatch = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_age WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[TENANT_SCOPE_MISMATCH]]
    );
    assert.equal(Number(mismatch.rows[0].n), 0);

    const emptyTags = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.open_ar_age WHERE TRIM(tenant_id::text) = ANY($1::text[])",
      [[]]
    );
    assert.equal(Number(emptyTags.rows[0].n), 0);

    const otherTenant = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises WHERE tenant_id = $1::uuid AND follow_up_at >= " +
        nyTodaySql,
      [TENANT_B]
    );
    const scoped = await db.query<{ n: number }>(
      "SELECT COUNT(*)::int as n FROM public.collection_promises WHERE tenant_id = $1::uuid AND follow_up_at >= " +
        nyTodaySql,
      [TENANT_A]
    );
    assert.equal(Number(otherTenant.rows[0].n), 1);
    assert.equal(Number(scoped.rows[0].n), 1);
  } finally {
    await db.close();
  }
});
