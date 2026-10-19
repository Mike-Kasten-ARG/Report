/**
 * Compact UTC business date for Operations Backorders.
 * Local to ops tables — do not route through app/lib/format/display.ts.
 */
function utcMdY(date: Date) {
  return date.getUTCMonth() + 1 + "/" + date.getUTCDate() + "/" + date.getUTCFullYear();
}

function unwrapDateValue(value: unknown): unknown {
  if (value && typeof value === "object" && !(value instanceof Date) && "value" in (value as { value?: unknown })) {
    return (value as { value?: unknown }).value;
  }
  return value;
}

export function formatOpsBusinessDate(value: unknown, empty = "—"): string {
  const raw = unwrapDateValue(value);
  if (raw == null || raw === "") return empty;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return empty;
    return utcMdY(raw);
  }

  const t = String(raw).trim();
  if (!t) return empty;

  const iso = t.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})/);
  if (iso) {
    return Number(iso[2]) + "/" + Number(iso[3]) + "/" + iso[1];
  }

  const mdy = t.match(/^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{2,4})\b/);
  if (mdy) {
    const year = mdy[3].length === 2 ? "20" + mdy[3] : mdy[3];
    return Number(mdy[1]) + "/" + Number(mdy[2]) + "/" + year;
  }

  if (/GMT|[A-Za-z]{3} [A-Za-z]{3} [0-9]{2} [0-9]{4}/.test(t)) {
    const parsed = new Date(t);
    if (!Number.isNaN(parsed.getTime())) return utcMdY(parsed);
  }

  return empty;
}
