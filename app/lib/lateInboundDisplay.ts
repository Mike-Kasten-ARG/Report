/** Late Inbound list display: line overlay never beats a positive header open $. */

export type LateLineAgg = {
  qtyOpen: number | null;
  ext: number | null;
  prods: string[];
};

function toNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function poText(value: unknown) {
  return String(value == null ? "" : value).trim();
}

/** Qty Open cell: unmapped/NULL/0 paints "—", never a fake 0. */
export function displayQtyOpen(lineQty: unknown): number | null {
  const qty = toNum(lineQty);
  if (qty == null || !(qty > 0)) return null;
  return qty;
}

/** Open $: a 0 or NULL line ext never replaces a positive header open $. */
export function displayOpenValue(headerOpen: unknown, lineExt: unknown): number | null {
  const header = toNum(headerOpen);
  const line = toNum(lineExt);
  if (line != null && line > 0) return line;
  if (header != null && header > 0) return header;
  if (line != null) return line;
  return header;
}

export function overlayLateOpenRow(headerOpen: unknown, extra: LateLineAgg | null | undefined) {
  const lineQty = extra ? extra.qtyOpen : null;
  const lineExt = extra ? extra.ext : null;
  const prods = extra && Array.isArray(extra.prods) ? extra.prods : [];
  return {
    qtyOpen: displayQtyOpen(lineQty),
    openLineValue: displayOpenValue(headerOpen, lineExt),
    products: prods.length ? prods.join(", ") : "",
  };
}

export function aggregateLateLines(lineRows: unknown[]): Record<string, LateLineAgg> {
  const linesByPo: Record<string, LateLineAgg> = {};
  const list = Array.isArray(lineRows) ? lineRows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i] && typeof list[i] === "object" ? (list[i] as Record<string, unknown>) : {};
    const po = poText(row.po_num);
    if (!po) continue;
    if (!linesByPo[po]) linesByPo[po] = { qtyOpen: null, ext: null, prods: [] };
    const acc = linesByPo[po];
    const q = toNum(row.qty_open);
    const e = toNum(row.ext);
    if (q != null) acc.qtyOpen = (acc.qtyOpen == null ? 0 : acc.qtyOpen) + q;
    if (e != null) acc.ext = (acc.ext == null ? 0 : acc.ext) + e;
    const prod = poText(row.prod);
    if (prod && acc.prods.indexOf(prod) < 0 && acc.prods.length < 4) acc.prods.push(prod);
  }
  return linesByPo;
}

export function listedPoNums(rows: { poNum?: unknown }[]): string[] {
  const out: string[] = [];
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const po = poText(list[i] && list[i].poNum);
    if (po && out.indexOf(po) < 0) out.push(po);
  }
  return out;
}

/** Bind listed page POs so every loaded header can get its lines (no global 400-row cap). */
export function listedPoInSql(poExpr: string, poNums: string[], startParam: number) {
  const nums: string[] = [];
  const list = Array.isArray(poNums) ? poNums : [];
  for (let i = 0; i < list.length; i++) {
    const po = poText(list[i]);
    if (po && nums.indexOf(po) < 0) nums.push(po);
  }
  if (!nums.length) return { sql: "FALSE", params: [] as string[] };
  const placeholders: string[] = [];
  const start = Number(startParam) || 1;
  for (let i = 0; i < nums.length; i++) placeholders.push("$" + (start + i));
  return {
    sql: "TRIM((" + poExpr + ")::text) IN (" + placeholders.join(", ") + ")",
    params: nums,
  };
}

export function lateLineOrderSql(lineNumExpr?: string | null) {
  return "po_num ASC" + (lineNumExpr ? ", " + lineNumExpr + " ASC NULLS LAST" : "");
}
