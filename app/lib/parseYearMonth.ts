import { parseDimensionFilters } from "./dimensionFilters";
import { capIsoToNyToday, nyCalendarIso, yoyYearWindow } from "./years";

export function parseYearMonth(request: Request, now = new Date()) {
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

  const yoy = yoyYearWindow(now);
  const today = nyCalendarIso(now);
  const startDate = validYear
    ? `${validYear}-${String(validMonth || 1).padStart(2, "0")}-01`
    : yoy.startDate;
  const rawEnd = validYear
    ? validMonth
      ? new Date(Date.UTC(validYear, validMonth, 0)).toISOString().slice(0, 10)
      : `${validYear}-12-31`
    : yoy.endDate;
  const endDate = capIsoToNyToday(rawEnd || today, now);

  const salesmanRaw = (searchParams.get("salesman") || "").trim();
  const branchRaw = (searchParams.get("branch") || "").trim();
  const salesman = salesmanRaw && salesmanRaw !== "all" ? salesmanRaw : null;
  const branch = branchRaw && branchRaw !== "all" ? branchRaw : null;
  const dims = parseDimensionFilters(searchParams);

  return {
    startDate,
    endDate,
    salesman,
    branch,
    year: validYear,
    month: validMonth,
    productLines: dims.productLines,
    priceGroups: dims.priceGroups,
    productLine: dims.productLine,
    priceGroup: dims.priceGroup,
  };
}
