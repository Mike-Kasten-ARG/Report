/** Map live / Eclipse / camelCase PO line rows onto the Open PO detail columns. */

export type PoLine = {
  prod: string;
  prodDesc: string;
  whse: string;
  qtyOrd: number | null;
  qtyRcv: number | null;
  qtyOpen: number | null;
  price: number | null;
  ext: number | null;
  complete: string;
};

export type PoLineFallbacks = {
  whse?: string | null;
  prodDesc?: string | null;
};

export const PO_LINE_ALIASES = {
  prod: ["prod", "PROD", "product", "prod_num", "prod_id", "item", "sku", "item_number", "PROD#"],
  prodDesc: [
    "prodDesc",
    "prod_desc",
    "PROD.DESC",
    "description",
    "desc",
    "item_desc",
    "item_description",
    "pdesc",
  ],
  whse: ["whse", "WHSE", "warehouse", "LINE.ITEM.WHSE", "whse_num", "WHSE#", "line_whse"],
  qtyOrd: [
    "qtyOrd",
    "qty_ord",
    "ORIG.ORD.QTY",
    "QTYORD",
    "QTY.ORD",
    "orig_ord_qty",
    "qty_ordered",
    "ord_qty",
    "ORD.QTY",
    "QTY.ORDERED",
    "qty",
  ],
  qtyRcv: [
    "qtyRcv",
    "qty_rcv",
    "QTY.RCV",
    "QTY.REC",
    "QTYRCV",
    "qty_rec",
    "qty_received",
    "received_qty",
    "REC.QTY",
    "QTY.SHP",
    "qnty",
  ],
  qtyOpen: [
    "qtyOpen",
    "qty_open",
    "actbal_due",
    "QTY.OPEN",
    "open_qty",
    "OPEN.QTY",
    "QTY.BO",
    "bal_due",
    "balance_due",
  ],
  price: ["price", "net_price", "PRICE", "NET.PRICE", "UNIT.COST", "unit_cost", "UNIT.PR", "cost"],
  ext: [
    "ext",
    "LINE.EXT",
    "EXT.AMT",
    "COST.EXT",
    "ext_amt",
    "line_ext",
    "extended",
    "NET.EXT",
    "gui_extended",
    "ext_value",
    "amount",
  ],
  complete: [
    "complete",
    "line_comp",
    "COMPLETE",
    "LINE.FILLED",
    "closed",
    "FILLED",
    "LINE.STAT",
    "line_status",
    "stat",
  ],
} as const;

function normKey(name: string) {
  return String(name || "")
    .toLowerCase()
    .replace(/#/g, "num")
    .replace(/[^a-z0-9]+/g, "");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isBlank(value: unknown) {
  if (value == null) return true;
  if (typeof value === "number") return !Number.isFinite(value);
  const text = String(value).trim();
  if (!text) return true;
  return text === "—" || text === "-" || text === "–";
}

function flattenPoLineRow(row: unknown): Record<string, unknown> {
  const rec = asRecord(row);
  if (!rec) return {};
  const nestedNames = ["line", "fields", "columns", "detail"];
  let merged: Record<string, unknown> = {};
  for (let i = 0; i < nestedNames.length; i++) {
    const inner = asRecord(rec[nestedNames[i]]);
    if (inner) merged = Object.assign(merged, inner);
  }
  return Object.assign(merged, rec);
}

function readAliased(row: Record<string, unknown>, aliases: readonly string[]): unknown {
  const keys = Object.keys(row);
  const lower: Record<string, string> = {};
  const norms: Record<string, string> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const lo = key.toLowerCase();
    if (lower[lo] == null) lower[lo] = key;
    const n = normKey(key);
    if (n && norms[n] == null) norms[n] = key;
  }
  for (let a = 0; a < aliases.length; a++) {
    const alias = aliases[a];
    if (Object.prototype.hasOwnProperty.call(row, alias) && !isBlank(row[alias])) return row[alias];
    const lo = lower[String(alias).toLowerCase()];
    if (lo != null && !isBlank(row[lo])) return row[lo];
    const n = norms[normKey(alias)];
    if (n != null && !isBlank(row[n])) return row[n];
  }
  return null;
}

function textValue(value: unknown, fallback = "") {
  const t = String(value == null ? "" : value).trim();
  if (!t || t === "—" || t === "-" || t === "–") return fallback;
  return t;
}

function numValue(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const t = String(value)
    .trim()
    .replace(/,/g, "")
    .replace(/ /g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function pickCol(cols: string[], aliases: readonly string[], used: Record<string, boolean>) {
  const lower: string[] = [];
  const norms: string[] = [];
  for (let i = 0; i < cols.length; i++) {
    lower.push(String(cols[i] || "").toLowerCase());
    norms.push(normKey(cols[i]));
  }
  for (let a = 0; a < aliases.length; a++) {
    const want = String(aliases[a] || "").toLowerCase();
    const idx = lower.indexOf(want);
    if (idx >= 0 && !used[cols[idx]]) return cols[idx];
  }
  for (let a = 0; a < aliases.length; a++) {
    const want = normKey(aliases[a]);
    if (!want) continue;
    for (let i = 0; i < norms.length; i++) {
      if (norms[i] === want && !used[cols[i]]) return cols[i];
    }
  }
  return null;
}

/** Warehouse extract columns that can populate the Open PO line table. */
export function pickPoLineSourceColumns(cols: string[]): string[] {
  const used: Record<string, boolean> = {};
  const out: string[] = [];
  const fields = Object.keys(PO_LINE_ALIASES) as (keyof typeof PO_LINE_ALIASES)[];
  for (let i = 0; i < fields.length; i++) {
    const col = pickCol(cols, PO_LINE_ALIASES[fields[i]], used);
    if (col) {
      used[col] = true;
      out.push(col);
    }
  }
  return out;
}

export function normalizePoLine(row: unknown, fallbacks?: PoLineFallbacks): PoLine {
  const flat = flattenPoLineRow(row);
  const prod = textValue(readAliased(flat, PO_LINE_ALIASES.prod));
  const prodDesc =
    textValue(readAliased(flat, PO_LINE_ALIASES.prodDesc)) ||
    textValue(fallbacks && fallbacks.prodDesc) ||
    prod;
  const whse =
    textValue(readAliased(flat, PO_LINE_ALIASES.whse)) || textValue(fallbacks && fallbacks.whse);
  const qtyOrd = numValue(readAliased(flat, PO_LINE_ALIASES.qtyOrd));
  let qtyRcv = numValue(readAliased(flat, PO_LINE_ALIASES.qtyRcv));
  const qtyOpen = numValue(readAliased(flat, PO_LINE_ALIASES.qtyOpen));
  const price = numValue(readAliased(flat, PO_LINE_ALIASES.price));
  let ext = numValue(readAliased(flat, PO_LINE_ALIASES.ext));
  if (ext == null && qtyOrd != null && price != null) ext = qtyOrd * price;
  if (qtyRcv == null && qtyOrd != null && qtyOpen != null) qtyRcv = Math.max(0, qtyOrd - qtyOpen);
  return {
    prod: prod,
    prodDesc: prodDesc,
    whse: whse,
    qtyOrd: qtyOrd,
    qtyRcv: qtyRcv,
    qtyOpen: qtyOpen,
    price: price,
    ext: ext,
    complete: textValue(readAliased(flat, PO_LINE_ALIASES.complete)),
  };
}

export function mapPoDetailLines(rows: unknown[], fallbacks?: PoLineFallbacks): PoLine[] {
  const out: PoLine[] = [];
  if (!Array.isArray(rows)) return out;
  for (let i = 0; i < rows.length; i++) out.push(normalizePoLine(rows[i], fallbacks));
  return out;
}
