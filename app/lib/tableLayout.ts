export type TableColumnRole = "name" | "money" | "date" | "text";

export function tableColumnRole(key: string, label: string): TableColumnRole {
  const k = String(key || "").toLowerCase();
  const text = String(label || "").toLowerCase().trim();
  if (/date|due/.test(k) || text.indexOf("date") >= 0) return "date";
  if (
    /(amt|amount|revenue|mdse|price|cost|freight|balance|money)/.test(k) ||
    /^(sales|gp|value|total|damage)$/.test(k) ||
    /(leak|damage|amount|amt|sales|gp|value|total)$/.test(k) ||
    /pct$/.test(k) ||
    /\$|%$/.test(text)
  ) {
    return "money";
  }
  if (
    /^(custnm|custname|customer|name|vendor|vendorname|description|shipto|shipname|salesman)$/.test(k) ||
    text === "customer" ||
    text === "name" ||
    text === "vendor"
  ) {
    return "name";
  }
  return "text";
}

export const TABLE_CHAR_PX = 8;
export const TABLE_CELL_PAD_PX = 28;

/** Pixel estimate for a nowrap table cell (text-sm + px-2). */
export function measureTableTextPx(text: unknown): number {
  const raw = String(text == null ? "" : text);
  return Math.ceil(raw.length * TABLE_CHAR_PX) + TABLE_CELL_PAD_PX;
}

export function tableScrollCellClass(role: TableColumnRole): string {
  const align = role === "money" ? "text-right tabular-nums " : "";
  return align + "whitespace-nowrap overflow-visible";
}

export function tableFixedCellClass(role: TableColumnRole): string {
  const align = role === "money" ? "text-right tabular-nums " : "";
  return align + "truncate whitespace-nowrap";
}

/** Minimum pixels so inventory (and other wide) headings/values do not collapse to ellipses. */
export function tableColumnMinWidthPx(key: string, label: string): number {
  const k = String(key || "").toLowerCase();
  const text = String(label || "").toLowerCase();
  if (/invoice|custnum|cust_num|customer #/.test(k + " " + text)) return 152;
  if (k === "paid" || k === "checkamount" || text === "applied $" || text === "check $") return 148;
  if (k === "prod") return 128;
  if (k === "ordernum") return 112;
  if (k === "status") return 120;
  if (k === "qtybo" || k === "qtyord" || k === "qtyopen" || /backordered quantity/.test(text)) return 168;
  if (k === "openmdse" || text === "bo $") return 120;
  if (k === "warehouse" || k === "warehouses") return 112;
  if (k === "unitcost") return 144;
  if (k === "oh" || k === "value") return 136;
  if (/demand|cover|inbound|outbound|committed|available|primary|overall|product line|demand rule/.test(k + " " + text)) {
    return 140;
  }
  const role = tableColumnRole(key, label);
  if (role === "name") return 176;
  if (role === "money") return 140;
  if (role === "date") return 104;
  return 108;
}

/** Min-width large enough for the header and the widest value on the opt-in scroll layout. */
export function tableColumnFitWidthPx(key: string, label: string, values: unknown[]): number {
  let widest = measureTableTextPx(String(label || "") + " ↑");
  const rows = values || [];
  for (let i = 0; i < rows.length; i++) {
    const w = measureTableTextPx(rows[i]);
    if (w > widest) widest = w;
  }
  return Math.max(widest, tableColumnMinWidthPx(key, label));
}

/**
 * One mechanism: inset box-shadow. Table border-collapse drops border-right
 * from computed style, and an outset shadow is painted outside the cell (clipped
 * or covered). Inline inset stays on the element and shows in both themes.
 */
export const TABLE_STICKY_EDGE_SHADOW = "inset -1px 0 0 rgb(var(--m-border))";

/** Wide sticky body cells: stay opaque while following row zebra/hover. */
export const TABLE_STICKY_FILL_CLASS = "dt-sticky-fill";

export function tableStickyEdgeStyle(wide: boolean, isLastSticky: boolean): { boxShadow?: string } {
  return wide && isLastSticky ? { boxShadow: TABLE_STICKY_EDGE_SHADOW } : {};
}

export function tableStickyFillClass(wide: boolean, isSticky: boolean, header?: boolean): string {
  return wide && isSticky && !header ? TABLE_STICKY_FILL_CLASS : "";
}

export function inventoryStickyKeys(columnKeys: string[]): string[] {
  const keys = columnKeys || [];
  const sticky: string[] = [];
  if (keys.indexOf("tenant") >= 0) sticky.push("tenant");
  if (keys.indexOf("tenantLabel") >= 0) sticky.push("tenantLabel");
  if (keys.indexOf("prod") >= 0) sticky.push("prod");
  if (keys.indexOf("warehouse") >= 0) sticky.push("warehouse");
  else if (keys.indexOf("warehouses") >= 0) sticky.push("warehouses");
  return sticky;
}

/** Backorder drill/detail: keep Order # plus Product (lines) or Customer (headers) while scrolling. */
export function backorderStickyKeys(columnKeys: string[]): string[] {
  const keys = columnKeys || [];
  const sticky: string[] = [];
  if (keys.indexOf("orderNum") >= 0) sticky.push("orderNum");
  if (keys.indexOf("prod") >= 0) sticky.push("prod");
  else if (keys.indexOf("orderNum") >= 0 && keys.indexOf("customer") >= 0) sticky.push("customer");
  return sticky;
}

/** Backorder drill (`dash=orders`, `bo=1`) at line or header grain. */
export function isBackorderWideTable(
  data: { dash?: unknown; bo?: unknown; grain?: unknown; metric?: unknown } | null | undefined
): boolean {
  if (!data) return false;
  if (String(data.dash || "") !== "orders") return false;
  const bo = String(data.bo == null ? "" : data.bo).toLowerCase().trim();
  if (bo !== "1" && bo !== "true") return false;
  const grain = String(data.grain == null ? "" : data.grain).toLowerCase().trim();
  if (grain === "headers" || grain === "lines") return true;
  return String(data.metric == null ? "" : data.metric).toLowerCase().trim() === "lines";
}

export function stickyColumnOffsets(
  visibleKeys: string[],
  stickyKeys: string[],
  minWidths: Record<string, number>
): Record<string, number> {
  const sticky = stickyKeys || [];
  const out: Record<string, number> = {};
  let left = 0;
  for (let i = 0; i < visibleKeys.length; i++) {
    const key = visibleKeys[i];
    if (sticky.indexOf(key) < 0) continue;
    out[key] = left;
    left += minWidths[key] || 108;
  }
  return out;
}
