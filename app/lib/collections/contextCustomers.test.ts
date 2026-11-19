import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COLLECTIONS_AGING_TODAY_SQL,
  collectionsAgingDaysPastDueSql,
} from "./aging";
import { collectionsBucketSqlCase } from "./buckets";
import { parseContextBucket } from "./contextCustomers";
import { warehouseDateSql } from "../openArOverdue";

test("context customer list honors Letters bucket aliases without owning buckets.ts", function () {
  assert.equal(parseContextBucket("0-30"), "1-30");
  assert.equal(parseContextBucket("1-30"), "1-30");
  assert.equal(parseContextBucket("31-60"), "30-60");
  assert.equal(parseContextBucket("120+"), "120+");
  assert.equal(parseContextBucket("all"), null);
  assert.equal(parseContextBucket(""), null);
  assert.equal(parseContextBucket("current"), "current");
});

test("contextCustomers parks unknown due in Current and does not age off inv_date", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/collections/contextCustomers.ts"), "utf8");
  assert.equal(src.indexOf("WHEN due_date IS NULL THEN NULL") >= 0, true);
  assert.equal(src.indexOf(COLLECTIONS_AGING_TODAY_SQL + " - due_date") >= 0, true);
  assert.equal(src.indexOf("CURRENT_DATE - inv_date") < 0, true);
  assert.equal(src.indexOf("WHEN inv_date IS NOT NULL THEN") < 0, true);
  assert.equal(src.indexOf("WHEN days_past_due IS NULL THEN 'current'") >= 0, true);
});

test("PGlite contextCustomers unknown due stays Current even with an old inv_date", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const nowExpr = "'2026-11-11 00:30:00+00'::timestamptz";
    const daysSql = collectionsAgingDaysPastDueSql("due_date", nowExpr);
    const bucketSql = collectionsBucketSqlCase("(" + daysSql + ")");
    const result = await db.query<{ days_past_due: number | null; age_bucket: string; inv_date_days: number }>(
      "SELECT " +
        daysSql +
        " as days_past_due, " +
        bucketSql +
        " as age_bucket, " +
        "((" +
        nowExpr +
        " AT TIME ZONE 'America/New_York')::date - inv_date) as inv_date_days" +
        " FROM (SELECT " +
        warehouseDateSql("due_raw") +
        " as due_date, " +
        warehouseDateSql("inv_raw") +
        " as inv_date FROM (SELECT NULL::text as due_raw, '20200101'::text as inv_raw) raw) x"
    );
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].days_past_due, null);
    assert.equal(result.rows[0].age_bucket, "current");
    assert.ok(Number(result.rows[0].inv_date_days) > 120);
  } finally {
    await db.close();
  }
});
