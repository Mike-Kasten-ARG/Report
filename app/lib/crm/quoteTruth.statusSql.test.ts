import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { statusSql } from "./quoteTruth";
import { deriveQuoteStatus } from "./quoteTruthModel";

const here = dirname(fileURLToPath(import.meta.url));
const now = new Date("2026-11-10T17:00:00.000Z");

const CASES: Array<{
  name: string;
  converted: boolean;
  allStatus: string;
  expDate: string;
  expected: "converted" | "expired" | "open";
}> = [
  {
    name: "converted+expired-date",
    converted: true,
    allStatus: "Q,F,V",
    expDate: "01/07/2025",
    expected: "converted",
  },
  {
    name: "E flag with a future date",
    converted: false,
    allStatus: "Q,E,V",
    expDate: "12/31/2099",
    expected: "expired",
  },
  {
    name: "no E flag with a past date (Q057464 shape)",
    converted: false,
    allStatus: "Q,F,V",
    expDate: "01/07/2025",
    expected: "expired",
  },
  {
    name: "open",
    converted: false,
    allStatus: "Q,V",
    expDate: "12/31/2099",
    expected: "open",
  },
];

test("statusSql does not import BI quoteDashboardStatus and uses NY today", function () {
  const src = readFileSync(join(here, "quoteTruth.ts"), "utf8");
  assert.doesNotMatch(src, /quoteDashboardStatus/);
  assert.match(src, /America\/New_York/);
  assert.match(statusSql(), /America\/New_York/);
  assert.match(statusSql(), /position\('E' in COALESCE\(h\.all_status/);
});

test("statusSql matches deriveQuoteStatus on PGlite with explicit casts", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const sql =
      "SELECT " +
      statusSql() +
      " AS status FROM (SELECT $1::text AS all_status, $2::text AS exp_date) AS h" +
      " CROSS JOIN (SELECT CASE WHEN $3::boolean THEN 'Q1'::text ELSE NULL::text END AS quote_num) AS conv";
    assert.match(sql, /\$1::text/);
    assert.match(sql, /\$2::text/);
    assert.match(sql, /\$3::boolean/);
    for (let i = 0; i < CASES.length; i++) {
      const row = CASES[i];
      const derived = deriveQuoteStatus({
        converted: row.converted,
        allStatus: row.allStatus,
        expDate: row.expDate,
        now: now,
      });
      assert.equal(derived, row.expected, row.name + " deriveQuoteStatus");
      const result = await db.query(sql, [row.allStatus, row.expDate, row.converted]);
      const sqlStatus = String(result.rows[0] && (result.rows[0] as { status?: unknown }).status || "");
      assert.equal(sqlStatus, derived, row.name + " statusSql");
    }
  } finally {
    await db.close();
  }
});
