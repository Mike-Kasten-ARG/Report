import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nyToday } from "../collections/aging";
import { NY_TODAY_SQL, nyTodaySql } from "../years";
import { statusSql } from "./quoteTruth";
import { deriveQuoteStatus, parseInformDate } from "./quoteTruthModel";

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
    name: "E flag with a future date stays open (BI date rule)",
    converted: false,
    allStatus: "Q,E,V",
    expDate: "12/31/2099",
    expected: "open",
  },
  {
    name: "E flag with a past date still expires on the date",
    converted: false,
    allStatus: "Q,E,V",
    expDate: "01/07/2025",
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
  assert.doesNotMatch(src, /CURRENT_DATE/);
  assert.equal(NY_TODAY_SQL, "(now() AT TIME ZONE 'America/New_York')::date");
  assert.match(statusSql(), /America\/New_York/);
  assert.doesNotMatch(statusSql(), /CURRENT_DATE/);
  assert.doesNotMatch(statusSql(), /position\('E' in COALESCE\(h\.all_status/);
  assert.match(statusSql(), /make_date/);
  assert.match(statusSql(), /interval '1 month - 1 day'/);
  assert.match(statusSql(), /to_date\(NULLIF\(TRIM\(/);
  assert.match(statusSql(), /::int >= 1/);
  assert.match(statusSql(), /'20' \|\| split_part/);
  assert.match(statusSql(), /THEN to_date\(\(split_part/);
  assert.doesNotMatch(statusSql(), /THEN make_date/);
  assert.doesNotMatch(statusSql(), /'MM\/DD\/YY'/);
});

test("statusSql: quote expiring today is still open at 7:30 PM ET", async function () {
  const after7pmEt = new Date("2026-11-11T00:30:00.000Z");
  assert.equal(after7pmEt.toISOString().slice(0, 10), "2026-11-11");
  assert.equal(nyToday(after7pmEt), "2026-11-10");
  assert.equal(
    deriveQuoteStatus({ converted: false, allStatus: "Q,V", expDate: "11/10/2026", now: after7pmEt }),
    "open"
  );
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const todaySql = nyTodaySql("'2026-11-11 00:30:00+00'::timestamptz");
    const sql =
      "SELECT " +
      statusSql(todaySql) +
      " AS status FROM (SELECT $1::text AS all_status, $2::text AS exp_date) AS h" +
      " CROSS JOIN (SELECT CASE WHEN $3::boolean THEN 'Q1'::text ELSE NULL::text END AS quote_num) AS conv";
    const result = await db.query(sql, ["Q,V", "11/10/2026", false]);
    const sqlStatus = String(result.rows[0] && (result.rows[0] as { status?: unknown }).status || "");
    assert.equal(sqlStatus, "open");
    const past = await db.query(sql, ["Q,V", "11/09/2026", false]);
    const pastStatus = String(past.rows[0] && (past.rows[0] as { status?: unknown }).status || "");
    assert.equal(pastStatus, "expired");
  } finally {
    await db.close();
  }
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

const DATE_CASES: Array<{
  name: string;
  expDate: string;
  parseIso: string;
  expected: "expired" | "open";
}> = [
  { name: "invalid MDY Feb 31", expDate: "02/31/2026", parseIso: "", expected: "open" },
  { name: "invalid MDY month 13", expDate: "13/40/2025", parseIso: "", expected: "open" },
  { name: "invalid ISO Feb 31", expDate: "2026-02-31", parseIso: "", expected: "open" },
  { name: "empty", expDate: "", parseIso: "", expected: "open" },
  { name: "valid past MDY", expDate: "01/07/2025", parseIso: "2025-01-07", expected: "expired" },
  { name: "valid future MDY", expDate: "12/31/2099", parseIso: "2099-12-31", expected: "open" },
  { name: "valid past ISO", expDate: "2025-01-07", parseIso: "2025-01-07", expected: "expired" },
  { name: "valid future ISO", expDate: "2099-12-31", parseIso: "2099-12-31", expected: "open" },
  { name: "year 0000 ISO is open, not a throw", expDate: "0000-01-01", parseIso: "", expected: "open" },
  { name: "year 0000 MDY is open, not a throw", expDate: "01/01/0000", parseIso: "", expected: "open" },
  { name: "YY 12/31/99 is 2099 open", expDate: "12/31/99", parseIso: "2099-12-31", expected: "open" },
  { name: "Feb 30 2024 leap year still invalid", expDate: "2/30/2024", parseIso: "", expected: "open" },
  { name: "YY Feb 29 2001 is open, not a throw", expDate: "02/29/01", parseIso: "", expected: "open" },
  { name: "YY Apr 31 2000 is open, not a throw", expDate: "04/31/00", parseIso: "", expected: "open" },
  { name: "YY Feb 29 2025 is open, not a throw", expDate: "02/29/25", parseIso: "", expected: "open" },
  { name: "YY Feb 29 2024 is a real leap day", expDate: "02/29/24", parseIso: "2024-02-29", expected: "expired" },
  { name: "hyphen MDY YY is open, not Date.parse 1999", expDate: "12-31-99", parseIso: "", expected: "open" },
  { name: "hyphen MDY Feb 31 is open, not Date.parse rollover", expDate: "02-31-2026", parseIso: "", expected: "open" },
  { name: "ISO year 0050 is year 50 not 1950", expDate: "0050-01-01", parseIso: "0050-01-01", expected: "expired" },
  { name: "5-digit MDY is not year 1000", expDate: "01/01/10000", parseIso: "", expected: "open" },
  { name: "tab before past MDY is open", expDate: "\t01/07/2025", parseIso: "", expected: "open" },
  { name: "tab after past MDY is open", expDate: "01/07/2025\t", parseIso: "", expected: "open" },
  { name: "newline before past MDY is open", expDate: "\n01/07/2025", parseIso: "", expected: "open" },
  { name: "newline after past MDY is open", expDate: "01/07/2025\n", parseIso: "", expected: "open" },
  { name: "tab before future MDY is open", expDate: "\t12/31/2099", parseIso: "", expected: "open" },
  { name: "tab after future MDY is open", expDate: "12/31/2099\t", parseIso: "", expected: "open" },
  { name: "newline before future MDY is open", expDate: "\n12/31/2099", parseIso: "", expected: "open" },
  { name: "newline after future MDY is open", expDate: "12/31/2099\n", parseIso: "", expected: "open" },
];

test("invalid, empty, and valid quote dates agree on JS and SQL and SQL does not throw", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const todaySql = nyTodaySql("'2026-11-10 17:00:00+00'::timestamptz");
    const sql =
      "SELECT " +
      statusSql(todaySql) +
      " AS status FROM (SELECT $1::text AS all_status, $2::text AS exp_date) AS h" +
      " CROSS JOIN (SELECT CASE WHEN $3::boolean THEN 'Q1'::text ELSE NULL::text END AS quote_num) AS conv";
    for (let i = 0; i < DATE_CASES.length; i++) {
      const row = DATE_CASES[i];
      assert.equal(parseInformDate(row.expDate), row.parseIso, row.name + " parseInformDate");
      const derived = deriveQuoteStatus({
        converted: false,
        allStatus: "Q,V",
        expDate: row.expDate,
        now: now,
      });
      assert.equal(derived, row.expected, row.name + " deriveQuoteStatus");
      const result = await db.query(sql, ["Q,V", row.expDate, false]);
      const sqlStatus = String(result.rows[0] && (result.rows[0] as { status?: unknown }).status || "");
      assert.equal(sqlStatus, derived, row.name + " statusSql");
    }
    await assert.doesNotReject(function () {
      return db.query(sql, ["Q,V", "02/31/2026", false]);
    });
    await assert.doesNotReject(function () {
      return db.query(sql, ["Q,V", "0000-01-01", false]);
    });
    await assert.doesNotReject(function () {
      return db.query(sql, ["Q,V", "12/31/99", false]);
    });
    await assert.doesNotReject(function () {
      return db.query(sql, ["Q,V", "2/30/2024", false]);
    });
    const untypedSql =
      "SELECT " +
      statusSql(todaySql) +
      " AS status FROM (SELECT $1 AS all_status, $2 AS exp_date) AS h" +
      " CROSS JOIN (SELECT CASE WHEN $3 THEN 'Q1' ELSE NULL END AS quote_num) AS conv";
    const yyDays = ["02/29/01", "04/31/00", "02/29/25", "02/29/24"];
    for (let i = 0; i < yyDays.length; i++) {
      const expDate = yyDays[i];
      await assert.doesNotReject(function () {
        return db.query(sql, ["Q,V", expDate, false]);
      }, "typed " + expDate);
      await assert.doesNotReject(function () {
        return db.query(untypedSql, ["Q,V", expDate, false]);
      }, "untyped " + expDate);
    }
    const followUps = [
      { name: "hyphen MDY YY", expDate: "12-31-99", expected: "open" },
      { name: "hyphen MDY Feb 31", expDate: "02-31-2026", expected: "open" },
      { name: "ISO year 0050", expDate: "0050-01-01", expected: "expired" },
      { name: "5-digit MDY", expDate: "01/01/10000", expected: "open" },
      { name: "tab before past MDY", expDate: "\t01/07/2025", expected: "open" },
      { name: "tab after past MDY", expDate: "01/07/2025\t", expected: "open" },
      { name: "newline before past MDY", expDate: "\n01/07/2025", expected: "open" },
      { name: "newline after past MDY", expDate: "01/07/2025\n", expected: "open" },
      { name: "tab before future MDY", expDate: "\t12/31/2099", expected: "open" },
      { name: "tab after future MDY", expDate: "12/31/2099\t", expected: "open" },
      { name: "newline before future MDY", expDate: "\n12/31/2099", expected: "open" },
      { name: "newline after future MDY", expDate: "12/31/2099\n", expected: "open" },
    ];
    for (let i = 0; i < followUps.length; i++) {
      const row = followUps[i];
      const typed = await db.query(sql, ["Q,V", row.expDate, false]);
      const typedStatus = String(typed.rows[0] && (typed.rows[0] as { status?: unknown }).status || "");
      assert.equal(typedStatus, row.expected, "typed " + row.name);
      const untyped = await db.query(untypedSql, ["Q,V", row.expDate, false]);
      const untypedStatus = String(
        untyped.rows[0] && (untyped.rows[0] as { status?: unknown }).status || ""
      );
      assert.equal(untypedStatus, row.expected, "untyped " + row.name);
      assert.equal(untypedStatus, typedStatus, "typed/untyped " + row.name);
    }
    assert.match(statusSql(), /make_date/);
    assert.match(statusSql(), /to_date\(NULLIF\(TRIM\(/);
    assert.match(statusSql(), /THEN to_date\(\(split_part/);
    assert.match(statusSql(), /::int >= 1/);
    assert.match(statusSql(), /'20' \|\| split_part/);
    assert.doesNotMatch(statusSql(), /THEN make_date/);
    assert.doesNotMatch(statusSql(), /'MM\/DD\/YY'/);
    assert.doesNotMatch(statusSql(), /position\('E'/);
  } finally {
    await db.close();
  }
});
