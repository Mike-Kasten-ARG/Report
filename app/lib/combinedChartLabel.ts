/**
 * Combined-mode chart labels and tenant colors. API rows already carry
 * tenant/tenantTag; single-tenant mode omits those fields so labels and
 * fills stay unchanged.
 */

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Stable fills keyed by tenant tag — not by bar order. */
export const TENANT_CHART_COLORS: Record<string, string> = {
  cpg: "#2563eb",
  bf: "#d97706",
};

const TENANT_CHART_FALLBACK = ["#7c3aed", "#059669", "#db2777", "#0891b2"];

export type TenantChartLegendItem = {
  tag: string;
  label: string;
  color: string;
};

function fallbackTenantColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  }
  return TENANT_CHART_FALLBACK[hash % TENANT_CHART_FALLBACK.length];
}

export function tenantChartColor(tag: unknown): string | null {
  const raw = str(tag).toLowerCase();
  if (!raw) return null;
  if (TENANT_CHART_COLORS[raw]) return TENANT_CHART_COLORS[raw];
  return fallbackTenantColor(raw);
}

export function combinedChartFill(
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined,
  fallback: string
): string {
  return tenantChartColor(row && (row.tenantTag || row.tenant)) || fallback;
}

export function tenantChartLegendItems(
  rows: Array<{ tenantTag?: unknown; tenant?: unknown } | null | undefined> | null | undefined
): TenantChartLegendItem[] {
  const list = Array.isArray(rows) ? rows : [];
  const seen: Record<string, boolean> = {};
  const out: TenantChartLegendItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const tag = str(list[i] && (list[i]!.tenantTag || list[i]!.tenant)).toLowerCase();
    if (!tag || seen[tag]) continue;
    const color = tenantChartColor(tag);
    if (!color) continue;
    seen[tag] = true;
    out.push({ tag: tag, label: tag.toUpperCase(), color: color });
  }
  out.sort(function (a, b) {
    return a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0;
  });
  return out;
}

/** Combined-row tenant tag. Empty in single mode (no tenant / tenantTag field). */
export function rowTenantTag(
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined
): string {
  return str(row && (row.tenantTag || row.tenant));
}

/** Stable group key so the same code in two tenants is not merged. */
export function combinedChartKey(
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined,
  body: string
): string {
  const tag = rowTenantTag(row).toLowerCase();
  const text = str(body);
  return tag ? tag + "|" + text : text;
}

/** Stamp tenant= on a drill query only when the row carries a tag (combined). */
export function withRowTenant<T>(
  query: T,
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined
): T & { tenant?: string } {
  const tag = rowTenantTag(row);
  if (!tag) return query as T & { tenant?: string };
  return Object.assign({}, query, { tenant: tag.toLowerCase() });
}

/** Freight / margin-leak invoice-row drill. Combined rows stamp tenant= on the URL itself. */
export function invoiceRowDrill(row: {
  invoice?: unknown;
  tenant?: unknown;
  tenantTag?: unknown;
} | null | undefined) {
  return withRowTenant({ metric: "invoices", invoice: String(row && row.invoice != null ? row.invoice : "") }, row);
}

export function combinedChartLabel(
  row: { tenantTag?: unknown; tenant?: unknown } | null | undefined,
  base: string
): string {
  const tag = rowTenantTag(row);
  const body = str(base);
  if (!tag) return body;
  return tag.toUpperCase() + " · " + body;
}

/** Clip the body only. Combined prefixes keep the space: "CPG · Name…". */
export function clipCombinedLabel(text: string, n: number): string {
  const value = String(text || "");
  if (value.length <= n) return value;
  const match = value.match(/^([A-Za-z0-9]+) · /);
  if (match) {
    const prefix = match[0];
    const body = value.slice(prefix.length);
    const bodyBudget = n - prefix.length;
    if (bodyBudget <= 1) return prefix + "…";
    return prefix + body.slice(0, bodyBudget - 1) + "…";
  }
  return value.slice(0, n - 1) + "…";
}

export function combinedCustomerChartLabel(row: {
  tenantTag?: unknown;
  tenant?: unknown;
  cust?: unknown;
  name?: unknown;
} | null | undefined): string {
  const cust = str(row && row.cust);
  const name = str(row && row.name);
  const tag = rowTenantTag(row);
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

export function combinedSalesmanChartLabel(row: {
  tenantTag?: unknown;
  tenant?: unknown;
  salesman?: unknown;
  label?: unknown;
  name?: unknown;
} | null | undefined): string {
  const base = str(row && (row.salesman != null ? row.salesman : row.label != null ? row.label : row.name)) || "Unknown";
  return combinedChartLabel(row, base);
}

export function combinedVendorChartLabel(row: {
  tenantTag?: unknown;
  tenant?: unknown;
  vendor?: unknown;
  name?: unknown;
} | null | undefined): string {
  return combinedChartLabel(row, str(row && (row.vendor != null ? row.vendor : row.name)) || "Unknown");
}
