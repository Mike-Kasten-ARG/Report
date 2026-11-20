/**
 * Shared SQL date parse for messy Inform NTE text dates.
 * Used by purchasing and Import Health MAX(as-of) — never ALTER nte_*.
 *
 * Invalid calendar days (2024-02-30, 02/30/2024, 20240230) must return NULL
 * rather than throw. Postgres `::timestamp` / `to_date` error on those, and a
 * CASE WHEN that only regex-matches still evaluates the THEN and aborts the query.
 */

function sqlTrim(expr: string) {
  return "TRIM((" + expr + ")::text)";
}

/** Inform / Postgres YY: 00–69 → 2000–2069, 70–99 → 1970–1999. */
function sqlYyToYear(yyExpr: string) {
  return (
    "(CASE WHEN ((" +
    yyExpr +
    ")::int) <= 69 THEN 2000 + ((" +
    yyExpr +
    ")::int) ELSE 1900 + ((" +
    yyExpr +
    ")::int) END)"
  );
}

/**
 * Calendar-valid Y-M-D (leap-year aware, year >= 1). `y`/`m`/`d` are SQL text
 * or int exprs. Used so 2024-02-30 / 0000-01-01 never reach `::timestamp` /
 * `to_date`.
 */
export function sqlYmdIsValid(yExpr: string, mExpr: string, dExpr: string) {
  const y = "((" + yExpr + ")::int)";
  const m = "((" + mExpr + ")::int)";
  const d = "((" + dExpr + ")::int)";
  const leap = "((" + y + " % 400 = 0) OR (" + y + " % 4 = 0 AND " + y + " % 100 <> 0))";
  const dim =
    "CASE " +
    m +
    " WHEN 1 THEN 31 WHEN 2 THEN CASE WHEN " +
    leap +
    " THEN 29 ELSE 28 END" +
    " WHEN 3 THEN 31 WHEN 4 THEN 30 WHEN 5 THEN 31 WHEN 6 THEN 30 WHEN 7 THEN 31 WHEN 8 THEN 31 WHEN 9 THEN 30 WHEN 10 THEN 31 WHEN 11 THEN 30 WHEN 12 THEN 31 ELSE 0 END";
  return "(" + y + " >= 1 AND " + m + " BETWEEN 1 AND 12 AND " + d + " BETWEEN 1 AND (" + dim + "))";
}

export function sqlDate(expr: string) {
  const t = sqlTrim(expr);
  const isoY = "substring(" + t + " from '^([0-9]{4})')";
  const isoM = "substring(" + t + " from '^[0-9]{4}[-/]([0-9]{1,2})')";
  const isoD = "substring(" + t + " from '^[0-9]{4}[-/][0-9]{1,2}[-/]([0-9]{1,2})')";
  const mdY = "substring(" + t + " from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{4})')";
  const mdM = "substring(" + t + " from '^([0-9]{1,2})')";
  const mdD = "substring(" + t + " from '^[0-9]{1,2}/([0-9]{1,2})')";
  const yy = "substring(" + t + " from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{2})')";
  const yyy = "substring(" + t + " from '^[0-9]{1,2}/[0-9]{1,2}/([0-9]{3})')";
  const dashY = "substring(" + t + " from '^[0-9]{1,2}-[0-9]{1,2}-([0-9]{4})')";
  const dashM = "substring(" + t + " from '^([0-9]{1,2})')";
  const dashD = "substring(" + t + " from '^[0-9]{1,2}-([0-9]{1,2})')";
  const ymdY = "substring(" + t + " from '^([0-9]{4})')";
  const ymdM = "substring(" + t + " from '^[0-9]{4}([0-9]{2})')";
  const ymdD = "substring(" + t + " from '^[0-9]{6}([0-9]{2})')";
  return (
    "CASE" +
    " WHEN NULLIF(" +
    t +
    ", '') IS NULL THEN NULL" +
    " WHEN " +
    t +
    " ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' AND " +
    sqlYmdIsValid(isoY, isoM, isoD) +
    " THEN " +
    t +
    "::timestamp::date" +
    " WHEN " +
    t +
    " ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' AND " +
    sqlYmdIsValid(mdY, mdM, mdD) +
    " THEN to_date(substring(" +
    t +
    " from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')" +
    " WHEN " +
    t +
    " ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' AND " +
    sqlYmdIsValid(sqlYyToYear(yy), mdM, mdD) +
    " THEN to_date(substring(" +
    t +
    " from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')" +
    " WHEN " +
    t +
    " ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{3}([^0-9]|$)' AND " +
    sqlYmdIsValid(sqlYyToYear("((" + yyy + ")::int % 100)"), mdM, mdD) +
    " THEN to_date(" +
    "substring(" +
    t +
    " from '^[0-9]{1,2}/[0-9]{1,2}/') || lpad(((substring(" +
    t +
    " from '[0-9]{3}$'))::int % 100)::text, 2, '0'), 'MM/DD/YY')" +
    " WHEN " +
    t +
    " ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' AND " +
    sqlYmdIsValid(dashY, dashM, dashD) +
    " THEN to_date(substring(" +
    t +
    " from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')" +
    " WHEN " +
    t +
    " ~ '^[0-9]{8}' AND " +
    sqlYmdIsValid(ymdY, ymdM, ymdD) +
    " THEN to_date(substring(" +
    t +
    " from '^[0-9]{8}'), 'YYYYMMDD')" +
    " ELSE NULL END"
  );
}

/**
 * Business calendar day for an extract timestamp.
 * Clock times convert to America/New_York before the date is taken, so a
 * UTC instant after midnight is still the prior Eastern business day.
 * Date-only Inform strings stay on sqlDate and are not shifted.
 */
export function sqlBusinessDate(expr: string) {
  const text = "NULLIF(" + sqlTrim(expr) + ", '')";
  return (
    "CASE" +
    " WHEN " +
    text +
    " IS NULL THEN NULL" +
    " WHEN " +
    text +
    " ~ '[T ][0-9]{1,2}:[0-9]{2}' THEN (" +
    text +
    "::timestamptz AT TIME ZONE 'America/New_York')::date" +
    " ELSE (" +
    sqlDate(expr) +
    ") END"
  );
}
