import { parseDimensionFilters } from "./dimensionFilters";
import { applySalesmanScope, parseSalesmanParam, type SalesmanScope } from "./auth/salesmanFilter";
import { parseProductFilter } from "./productFilter";
import { capIsoToNyToday, explicitDateRange, nyCalendarIso, yoyYearWindow } from "./years";

export function parseYearMonth(request: Request, now = new Date(), scope?: SalesmanScope | null) {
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
  const explicit = explicitDateRange(searchParams.get("from"), searchParams.get("to"), now);
  const startDate = explicit
    ? explicit.startDate
    : validYear
      ? `${validYear}-${String(validMonth || 1).padStart(2, "0")}-01`
      : yoy.startDate;
  const rawEnd = explicit
    ? explicit.endDate
    : validYear
      ? validMonth
        ? new Date(Date.UTC(validYear, validMonth, 0)).toISOString().slice(0, 10)
        : `${validYear}-12-31`
      : yoy.endDate;
  const endDate = capIsoToNyToday(rawEnd || today, now);

  const salesmanRaw = parseSalesmanParam(searchParams);
  const scoped = applySalesmanScope(salesmanRaw, scope);
  const branchRaw = (searchParams.get("branch") || "").trim();
  const branch = branchRaw && branchRaw !== "all" ? branchRaw : null;
  const dims = parseDimensionFilters(searchParams);
  const productLines = dims.productLines;
  const priceGroups = dims.priceGroups;
  const sku = parseProductFilter(searchParams);

  return {
    startDate,
    endDate,
    salesman: scoped.salesman,
    salesmen: scoped.salesmen,
    branch,
    year: validYear,
    month: validMonth,
    productLines: productLines,
    priceGroups: priceGroups,
    productLine: productLines.length ? productLines.join(",") : null,
    priceGroup: priceGroups.length ? priceGroups.join(",") : null,
    product: sku.product,
    productTenant: sku.productTenant,
  };
}
