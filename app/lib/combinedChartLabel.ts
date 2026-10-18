/**
 * Combined-mode chart labels. API rows already carry tenant/tenantTag;
 * single-tenant mode omits those fields so labels stay unchanged.
 */

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function combinedChartLabel(
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined,
  base: string
): string {
  const tag = str(row && row.tenantTag);
  const body = str(base);
  if (!tag) return body;
  return tag.toUpperCase() + " · " + body;
}

export function combinedCustomerChartLabel(row: {
  tenantTag?: unknown;
  cust?: unknown;
  name?: unknown;
} | null | undefined): string {
  const cust = str(row && row.cust);
  const name = str(row && row.name);
  const tag = str(row && row.tenantTag);
  if (!tag) return name || cust || "Unknown";
  const base = cust && name && name !== cust && name.indexOf(cust) !== 0 ? cust + " " + name : name || cust || "Unknown";
  return combinedChartLabel(row, base);
}

export function combinedProductChartLabel(row: {
  tenantTag?: unknown;
  product?: unknown;
} | null | undefined): string {
  return combinedChartLabel(row, str(row && row.product) || "Unknown");
}
