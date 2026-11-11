// @ts-nocheck
import { numOrNull, text } from "./purchasingQuery";

export type LateLineAgg = {
  qtyOpen: number;
  ext: number;
  prods: string[];
};

/**
 * Paint Late Inbound qty / Open $ from attached nte_po_d rows.
 * Header open $ stays authoritative when line ext is 0 or NULL.
 * Unmapped / NULL / 0 line qty paints as null so the table shows "—".
 */
export function overlayLateLineDisplay(headerOpen, lineAgg: LateLineAgg | null | undefined) {
  const header = numOrNull(headerOpen);
  const qty = lineAgg ? numOrNull(lineAgg.qtyOpen) : null;
  const ext = lineAgg ? numOrNull(lineAgg.ext) : null;
  const prods = lineAgg && Array.isArray(lineAgg.prods) ? lineAgg.prods : [];
  const qtyOpen = qty != null && qty > 0 ? qty : null;
  let openLineValue = header;
  if (ext != null && ext > 0) openLineValue = ext;
  else if (header != null && header > 0) openLineValue = header;
  return {
    qtyOpen: qtyOpen,
    openLineValue: openLineValue,
    products: prods.join(", "),
  };
}

export function aggregateLateLinesByPo(lineRows): Record<string, LateLineAgg> {
  const linesByPo: Record<string, LateLineAgg> = {};
  const rows = lineRows || [];
  for (let i = 0; i < rows.length; i++) {
    const po = text(rows[i].po_num);
    if (!po) continue;
    if (!linesByPo[po]) linesByPo[po] = { qtyOpen: 0, ext: 0, prods: [] };
    const q = numOrNull(rows[i].qty_open);
    const e = numOrNull(rows[i].ext);
    if (q != null) linesByPo[po].qtyOpen += q;
    if (e != null) linesByPo[po].ext += e;
    const prod = text(rows[i].prod);
    if (prod && linesByPo[po].prods.indexOf(prod) < 0 && linesByPo[po].prods.length < 4) {
      linesByPo[po].prods.push(prod);
    }
  }
  return linesByPo;
}

/**
 * Lines for the listed page only. ORDER BY po + line, no global LIMIT, so each
 * listed PO gets all of its lines or none.
 */
export function buildLateInboundLineSql(opts) {
  const dPo = opts.dPo;
  const lineOrder = opts.lineNum ? opts.lineNum + " ASC NULLS LAST" : "1";
  return (
    "SELECT TRIM((" +
    dPo +
    ")::text) as po_num, " +
    (opts.prod ? opts.prod + " as prod" : "NULL as prod") +
    ", " +
    (opts.qtySql || "NULL") +
    " as qty_open, " +
    (opts.extSql || "NULL") +
    " as ext FROM public.nte_po_d d WHERE TRIM(d.tenant_id::text) = ANY($2::text[]) AND TRIM((" +
    dPo +
    ")::text) = ANY($1::text[])" +
    (opts.extraWhere || "") +
    " ORDER BY TRIM((" +
    dPo +
    ")::text), " +
    lineOrder
  );
}

export function listedPoNums(rows): string[] {
  const out: string[] = [];
  const list = rows || [];
  for (let i = 0; i < list.length; i++) {
    const po = text(list[i].poNum || list[i].po_num);
    if (po && out.indexOf(po) < 0) out.push(po);
  }
  return out;
}
