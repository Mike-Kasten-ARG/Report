import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sqlBusinessDate, sqlDate, sqlYmdIsValid } from "./sqlDate";

test("extract clocks use America/New_York; date-only strings do not shift", function () {
  const clock = sqlBusinessDate("h.loaded_at");
  assert.match(clock, /AT TIME ZONE 'America\/New_York'/);
  assert.match(clock, /::timestamptz/);
  assert.match(clock, /\[T \]\[0-9\]\{1,2\}:\[0-9\]\{2\}/);
  const day = sqlDate("h.po_date");
  assert.doesNotMatch(day, /America\/New_York/);
  assert.match(clock, /::timestamp::date/);
});

test("purchasing as-of uses the business date and cannot run past today", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/purchasingLib.ts"), "utf8");
  assert.match(src, /sqlBusinessDate\(loadedCol\)/);
  assert.match(src, /capIsoToNyToday\(loaded\)/);
  assert.doesNotMatch(src, /sqlDate\(loadedCol\)/);
});

test("sqlDate calendar-guards every parse branch so 2024-02-30 cannot throw", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/sqlDate.ts"), "utf8");
  const sql = sqlDate("r.rec_date");
  assert.match(src, /export function sqlYmdIsValid/);
  assert.match(sql, /sqlYmdIsValid|BETWEEN 1 AND 12/);
  assert.ok((sql.match(/BETWEEN 1 AND 12/g) || []).length >= 5, "each parse branch is calendar-guarded");
  assert.match(sqlYmdIsValid("2024", "2", "30"), /BETWEEN 1 AND 12/);
  assert.match(sql, /% 400 = 0/);
});

test("PGlite sqlDate returns NULL for 2024-02-30 and keeps leap-day 2024-02-29", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.date_clock (raw text);" +
        "INSERT INTO public.date_clock (raw) VALUES" +
        " ('2024-02-29')," +
        " ('2024-02-30')," +
        " ('2024/02/30')," +
        " ('02/30/2024')," +
        " ('02-30-2024')," +
        " ('20240230')," +
        " ('02/29/2024')," +
        " ('2023-02-29')," +
        " ('not-a-date')," +
        " ('');"
    );
    const parsed = sqlDate("raw");
    const rows = await db.query<{ raw: string; d: string | null }>(
      "SELECT raw, to_char(" + parsed + ", 'YYYY-MM-DD') as d FROM public.date_clock ORDER BY raw NULLS LAST"
    );
    const byRaw: Record<string, string | null> = {};
    for (let i = 0; i < rows.rows.length; i++) {
      const row = rows.rows[i];
      byRaw[String(row.raw == null ? "" : row.raw)] = row.d == null ? null : String(row.d);
    }
    assert.equal(byRaw["2024-02-29"], "2024-02-29");
    assert.equal(byRaw["02/29/2024"], "2024-02-29");
    assert.equal(byRaw["2024-02-30"], null);
    assert.equal(byRaw["2024/02/30"], null);
    assert.equal(byRaw["02/30/2024"], null);
    assert.equal(byRaw["02-30-2024"], null);
    assert.equal(byRaw["20240230"], null);
    assert.equal(byRaw["2023-02-29"], null);
    assert.equal(byRaw["not-a-date"], null);
    assert.equal(byRaw[""], null);
  } finally {
    await db.close();
  }
});
