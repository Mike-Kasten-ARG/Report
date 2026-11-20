/**
 * Issue #641 item 1 — probe the 14-day CURRENT_DATE window.
 * #642 already moved leftover UTC-day sites (AP Open, open orders, ops,
 * predictive) off CURRENT_DATE. This file locks purchasing's 14-day receipts
 * and that those sites stay off CURRENT_DATE.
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
import { collectionsAgingTodaySql, NY_TODAY_SQL } from "./collections/aging";
import { RECENT_RECEIPT_DAYS } from "./purchasingQuery";
import { QUOTE_DASHBOARD_TODAY_SQL } from "./quoteDashboardStatus";
import { sqlDate } from "./sqlDate";
import { nyCalendarIso } from "./years";

const NY_TODAY = "2026-11-10";
const NY_NEXT = "2026-11-11";
const UTC_DAY = "2026-11-11";
const RECEIPT_EDGE = "2026-10-27";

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

test("#641 14-day recent receipts use NY today, not CURRENT_DATE; inventory is 84-day NY", function () {
  assert.equal(RECENT_RECEIPT_DAYS, 14);
  assert.equal(QUOTE_DASHBOARD_TODAY_SQL, NY_TODAY_SQL);
  const purchasing = repoSrc("app/lib/purchasingLib.ts");
  const query = repoSrc("app/lib/purchasingQuery.ts");
  assert.equal(purchasing.indexOf("CURRENT_DATE"), -1);
  assert.equal(query.indexOf("CURRENT_DATE"), -1);
  assert.equal(
    purchasing.indexOf(' >= (" + QUOTE_DASHBOARD_TODAY_SQL + " - ') >= 0,
    true
  );
  assert.equal(purchasing.indexOf("RECENT_RECEIPT_DAYS") >= 0, true);
  assert.match(query, /export const RECENT_RECEIPT_DAYS = 14/);

  const inv = repoSrc("app/lib/inventoryLib.ts");
  const invCore = repoSrc("app/lib/inventoryOverviewCore.ts");
  assert.equal(inv.indexOf("CURRENT_DATE"), -1);
  assert.equal(invCore.indexOf("CURRENT_DATE"), -1);
  assert.doesNotMatch(inv, / - 14\b/);
  assert.doesNotMatch(invCore, / - 14\b/);
  assert.equal(inv.indexOf(NY_TODAY_SQL) >= 0, true);
  assert.match(inv, /DEMAND_WEEKS \* 7/);

  const leftover626 = [
    "app/api/ap/open/route.ts",
    "app/lib/loadApDrilldown.ts",
    "app/lib/loadOpenOrderDrilldown.ts",
    "app/lib/opsLib.ts",
    "app/lib/predictive/cash.ts",
    "app/lib/predictive/sales.ts",
  ];
  for (let i = 0; i < leftover626.length; i++) {
    assert.equal(repoSrc(leftover626[i]).indexOf("CURRENT_DATE"), -1, leftover626[i] + " still CURRENT_DATE");
  }
});

test("PGlite #641 14-day receipt edge is NY today, not UTC CURRENT_DATE", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.receipts_clock (rec_date text NOT NULL);" +
        "INSERT INTO public.receipts_clock (rec_date) VALUES" +
        " ('" +
        RECEIPT_EDGE +
        "')," +
        " ('2026-11-10');"
    );
    for (let i = 0; i < CLOCKS.length; i++) {
      const clock = CLOCKS[i];
      const ny = collectionsAgingTodaySql(clock.nowExpr);
      const utc = utcTodaySql(clock.nowExpr);
      assert.equal(clock.asOf.toISOString().slice(0, 10), UTC_DAY, clock.name + " UTC day");
      assert.equal(nyCalendarIso(clock.asOf), clock.ny, clock.name + " NY day");

      const recNy = await db.query<{ n: number }>(
        "SELECT COUNT(*)::int as n FROM public.receipts_clock r WHERE " +
          sqlDate("r.rec_date") +
          " >= (" +
          ny +
          " - " +
          RECENT_RECEIPT_DAYS +
          ") AND r.rec_date = '" +
          RECEIPT_EDGE +
          "'"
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
          "'"
      );
      const recExpectNy = clock.ny === NY_TODAY ? 1 : 0;
      assert.equal(Number(recNy.rows[0].n), recExpectNy, clock.name + " NY receipt edge 2026-10-27");
      assert.equal(Number(recUtc.rows[0].n), 0, clock.name + " UTC already dropped 2026-10-27");
    }
  } finally {
    await db.close();
  }
});
