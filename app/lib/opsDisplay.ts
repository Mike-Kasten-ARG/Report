/**
 * Plain-language labels for Operations Dash charts.
 * Warehouse codes stay as filter keys; only the axis text changes.
 */

const NAME_KEYS = ["warehouseName", "name", "whseName", "label"];

function textOf(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isBareCode(value: string): boolean {
  return /^\d+$/.test(value);
}

function namedWarehouse(row?: Record<string, unknown>): string {
  if (!row) return "";
  for (let i = 0; i < NAME_KEYS.length; i++) {
    const name = textOf(row[NAME_KEYS[i]]);
    if (!name || /^unknown$/i.test(name) || isBareCode(name)) continue;
    return name;
  }
  return "";
}

/** "Atlanta" when the row has a name; otherwise "Warehouse 1" for a numeric code. */
export function warehouseChartLabel(value: unknown, row?: Record<string, unknown>): string {
  const named = namedWarehouse(row);
  if (named) return named;
  const raw = textOf(value);
  if (!raw || /^unknown$/i.test(raw)) return "Unknown warehouse";
  if (isBareCode(raw)) return "Warehouse " + raw;
  return raw;
}
