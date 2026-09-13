import { neon } from "@neondatabase/serverless";

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return neon(url);
}

export function parseYearMonth(request: Request) {
  const { searchParams } = new URL(request.url);
  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");
  const yearParsed = yearRaw ? parseInt(yearRaw, 10) : NaN;
  const monthParsed = monthRaw ? parseInt(monthRaw, 10) : NaN;
  const validYear =
    Number.isInteger(yearParsed) && yearParsed >= 1900 && yearParsed <= 2100
      ? yearParsed
      : null;
  const validMonth =
    Number.isInteger(monthParsed) && monthParsed >= 1 && monthParsed <= 12
      ? monthParsed
      : null;

  const startDate = validYear
    ? `${validYear}-${String(validMonth || 1).padStart(2, "0")}-01`
    : null;
  const endDate = validYear
    ? validMonth
      ? new Date(Date.UTC(validYear, validMonth, 0)).toISOString().slice(0, 10)
      : `${validYear}-12-31`
    : null;

  return { startDate, endDate };
}

type SqlClient = ReturnType<typeof getSql>;

/** Header table must be aliased as `h`. Open filter when startDate is null. */
export function headerDateBounds(
  sql: SqlClient,
  startDate: string | null,
  endDate: string | null
) {
  return sql`(${startDate}::date IS NULL OR h."INV.DATE"::date BETWEEN ${startDate}::date AND ${endDate}::date)`;
}
