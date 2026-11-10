/**
 * AskMike Backorder Report — live open-order backorder lines.
 *
 * CPO grain (not Operations /api/ops/backorders):
 *   nte_so_d ⋈ nte_so_h on (tenant, order#), QTY.BO > 0, PROD IS DISTINCT FROM 'SP'.
 *   $ = QTY.BO × NET.PRICE only. PRICE is a different UOM on ~7% of lines.
 */

import { combinedChartLabel } from "./combinedChartLabel";
import { invoiceDetailExcludeNonSalesSql, isNonSalesInvoiceProd } from "./invoiceDetailSalesFilter";
import { normalizeSeasonalSalesmanName } from "./seasonalSalesmanLabel";

export const BACKORDERS_FAILED = "Failed to load backorders";

export const ZERO_PRICE_NOTE =
  "NET.PRICE is never null, but it is 0 on some live BO lines. Those lines still count in line and qty totals at $0. Dollars use NET.PRICE only — not PRICE, which is per PRICE.PER.UOM and can differ from the order UOM.";

/** Same Seasonal No-Show / invoice SP exclusion, on nte_so_d. */
export const BACKORDER_PROD_SQL = invoiceDetailExcludeNonSalesSql("d");

/** QTY.BO / NET.PRICE parse: commas and spaces only (open-orders list style, not REGEXP). */
export const NTE_NUMERIC_SQL = 'REPLACE(REPLACE(TRIM({col}), \',\', \'\'), \' \', \'\')';

export function nteNumericSql(quotedCol: string): string {
  return "COALESCE(NULLIF(" + NTE_NUMERIC_SQL.replace("{col}", quotedCol) + ", '')::numeric, 0)";
}

export const QTY_BO_SQL = nteNumericSql('d."QTY.BO"');
export const NET_PRICE_SQL = nteNumericSql('d."NET.PRICE"');

/** $ = QTY.BO × NET.PRICE. Do not fall back to PRICE. */
export const BACKORDER_DOLLARS_SQL = "(" + QTY_BO_SQL + " * " + NET_PRICE_SQL + ")";

export const BACKORDER_LINE_PREDICATE_SQL =
  QTY_BO_SQL + " > 0\n    AND " + BACKORDER_PROD_SQL;

/**
 * Tenant-matched header join. INNER — a detail row without a same-tenant
 * header does not count.
 */
export const BACKORDER_HEADER_JOIN_SQL =
  'INNER JOIN public.nte_so_h h ON NULLIF(TRIM(h.order_num), \'\') = NULLIF(TRIM(d."ORDER#"), \'\') AND TRIM(h.tenant_id::text) = TRIM(d.tenant_id::text)';

/** Same dotted-date WHEN as /api/open-orders (MM.DD.YYYY, not an extra group). */
export const OPEN_ORDER_DATE_SQL = `CASE
              WHEN NULLIF(TRIM(h."date"), '') IS NULL THEN NULL
              WHEN TRIM(h."date") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(h."date")::timestamp::date
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{2}'), 'MM-DD-YY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}\\\\.[0-9]{1,2}\\\\.[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}\\\\.[0-9]{1,2}\\\\.[0-9]{4}'), 'MM.DD.YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{8}'), 'YYYYMMDD')
              WHEN TRIM(h."date") ~ '^[0-9]{5}(\\\\.[0-9]+)?$' THEN DATE '1899-12-30' + FLOOR(TRIM(h."date")::numeric)::int
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{4}'), 'DD-Mon-YYYY')
              WHEN TRIM(h."date") ~ '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(h."date") from '^[0-9]{1,2}-[A-Za-z]{3}-[0-9]{2}'), 'DD-Mon-YY')
              ELSE NULL
            END`;

function str(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Commas and blanks only — same as REPLACE(REPLACE(TRIM(...), ',', ''), ' ', ''). */
export function parseNteNumeric(value: unknown): number {
  if (value == null) return 0;
  const text = String(value).trim().replace(/,/g, "").replace(/ /g, "");
  if (!text) return 0;
  const n = Number(text);
  return Number.isFinite(n) ? n : 0;
}

export function parseQtyBo(value: unknown): number {
  return parseNteNumeric(value);
}

/** NET.PRICE only. Do not pass PRICE as a fallback. */
export function parseNetPrice(value: unknown): number {
  return parseNteNumeric(value);
}

export function backorderDollars(qtyBo: unknown, netPrice: unknown, price?: unknown): number {
  void price;
  return parseQtyBo(qtyBo) * parseNetPrice(netPrice);
}

export function isZeroPriceLine(netPrice: unknown): boolean {
  return parseNetPrice(netPrice) === 0;
}

/** A live SO line has no purchase order when PO# is blank. */
export function isBackorderWithoutPo(poNum: unknown): boolean {
  return str(poNum) === "";
}

/** Drill opt-in for the Not On PO card (blank PO# on the backorder line). */
export function isNotOnPoMode(value: unknown): boolean {
  const text = str(value).toLowerCase();
  return text === "1" || text === "true";
}

/** TRIM(PROD) IS DISTINCT FROM 'SP' — NULL and non-SP stay. */
export function isBackorderProdLine(prod: unknown): boolean {
  return !isNonSalesInvoiceProd(prod);
}

/** Order Writer label: "EM - Ellen Mayes". Combined prefix is applied by the page. */
export function formatWriterLabel(input: { initials?: unknown; name?: unknown }): string {
  const initials = str(input && input.initials);
  const pretty = normalizeSeasonalSalesmanName(input && input.name);
  if (!initials) return pretty;
  if (!pretty || pretty.toLowerCase() === "unknown" || pretty.toLowerCase() === initials.toLowerCase()) {
    return initials;
  }
  return initials + " - " + pretty;
}

export function writerFilterValue(row: { writer?: unknown; tenant?: unknown; tenantTag?: unknown }): string {
  const writer = str(row && row.writer);
  const tag = str(row && (row.tenant || row.tenantTag));
  if (!writer) return "";
  return tag ? tag + ":" + writer : writer;
}

export function salesmanFilterValue(row: { code?: unknown; salesman?: unknown; tenant?: unknown; tenantTag?: unknown }): string {
  const code = str(row && (row.code != null ? row.code : row.salesman));
  const tag = str(row && (row.tenant || row.tenantTag));
  if (!code) return "";
  return tag ? tag + ":" + code : code;
}

/** Opt-in orders-line drill/export grain that matches this report. */
export function isBackorderLineMode(value: unknown): boolean {
  const text = str(value).toLowerCase();
  return text === "1" || text === "true";
}

/** Same per-line predicate as the Backorder Report (NULL PROD stays). */
export function includeOpenOrderLineInBackorderDrill(line: {
  qtyBo?: unknown;
  prod?: unknown;
}): boolean {
  return parseQtyBo(line && line.qtyBo) > 0 && isBackorderProdLine(line && line.prod);
}

export type WriterCatalogItem = { value: string; label: string; tenant?: string };

/** Writer dropdown: value stays tag:code / bare code; label is "DG - Daniel Gray". */
/** CSV/Excel export query for the Backorder Report grain. */
export function backorderDrillExportSuffix(suffix: string): string {
  const qs = String(suffix || "").startsWith("?") ? String(suffix).slice(1) : String(suffix || "");
  const params = new URLSearchParams(qs);
  params.set("dash", "orders");
  params.set("metric", "lines");
  params.set("status", "Back Order");
  params.set("bo", "1");
  return "?" + params.toString();
}

/**
 * Keep a backorder dropdown selection only when it is still in the live catalog.
 * Combined → single-tenant remaps (cpg:EM vs EM) and narrowed lists drop the stale value.
 * Empty string is the "All …" choice so FilterSelect lands on allLabel, not a blank option.
 */
export function reconcileBackorderFilterSelection(input: {
  selected?: unknown;
  catalog?: Array<{ value?: unknown; id?: unknown } | string> | null;
}): string {
  const selected = String(input && input.selected != null ? input.selected : "").trim();
  if (!selected || selected === "all") return "";
  const rawCatalog = input && input.catalog;
  const catalog = Array.isArray(rawCatalog) ? rawCatalog : [];
  for (let i = 0; i < catalog.length; i++) {
    const item = catalog[i];
    const value =
      typeof item === "string"
        ? item.trim()
        : String((item && (item.value != null ? item.value : item.id)) || "").trim();
    if (value && value === selected) return selected;
  }
  return "";
}

export function presentWriterCatalog(
  rows: Array<{ label?: unknown; tenant_tag?: unknown; tenantTag?: unknown; name?: unknown }> | null | undefined,
  combined: boolean
): WriterCatalogItem[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: WriterCatalogItem[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const code = str(list[i].label);
    const tag = str(list[i].tenant_tag || list[i].tenantTag);
    if (!code) continue;
    if (combined && !tag) continue;
    const value = combined ? tag + ":" + code : code;
    const key = value.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    const body = formatWriterLabel({ initials: code, name: list[i].name });
    const rec: WriterCatalogItem = {
      value: value,
      label: combined ? combinedChartLabel({ tenant: tag }, body) : body,
    };
    if (combined) rec.tenant = tag;
    out.push(rec);
  }
  out.sort(function (a, b) {
    if (a.label < b.label) return -1;
    if (a.label > b.label) return 1;
    return 0;
  });
  return out;
}
