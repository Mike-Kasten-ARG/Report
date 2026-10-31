/**
 * Shared SQL date parse for messy Inform NTE text dates.
 * Used by purchasing and Import Health MAX(as-of) — never ALTER nte_*.
 */

export function sqlDate(expr: string) {
  return (
    "CASE" +
    " WHEN NULLIF(TRIM((" + expr + ")::text), '') IS NULL THEN NULL" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM((" + expr + ")::text)::timestamp::date" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{3}([^0-9]|$)' THEN to_date(" +
    "substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}/[0-9]{1,2}/') || lpad(((substring(TRIM((" + expr + ")::text) from '[0-9]{3}$'))::int % 100)::text, 2, '0'), 'MM/DD/YY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{8}'), 'YYYYMMDD')" +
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
  const text = "NULLIF(TRIM((" + expr + ")::text), '')";
  return (
    "CASE" +
    " WHEN " + text + " IS NULL THEN NULL" +
    " WHEN " + text + " ~ '[T ][0-9]{1,2}:[0-9]{2}' THEN (" + text + "::timestamptz AT TIME ZONE 'America/New_York')::date" +
    " ELSE (" + sqlDate(expr) + ") END"
  );
}
