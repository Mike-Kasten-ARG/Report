// @ts-nocheck
import { numOrNull, text } from "./purchasingQuery";
import { qi, sqlMoneyNull } from "./purchasingSchema";

// Fail-safe: LATE_LINE_ROW_MAX=5000 (LIMIT 5001). Later unfetched POs and any
// straddling PO never enter the overlay map, so Qty shows as —.
export const LATE_LINE_ROW_MAX = 5000;

/** Late Inbound overlay only. Does not change loadPoSchema DETAIL_ALIASES. */
const LATE_QTY_OPEN_ALIASES = [
  "actbal_due",
  "QTY.OPEN",
  "qty_open",
  "open_qty",
  "OPEN.QTY",
  "QTY.BO",
  "bal_due",
  "balance_due",
];
const LATE_PROD_ALIASES = ["product", "PROD", "prod", "prod_num", "item", "sku"];
const LATE_LINE_NUM_ALIASES = ["line_cnt", "LINE#", "line_num", "seq", "line", "LINE.CNT"];

function normKey(name: string) {
  return String(name || "")
    .toLowerCase()
    .replace(/#/g, "num")
    .replace(/[^a-z0-9]+/g, "");
}

function pickCol(cols: string[], aliases: readonly string[]) {
  const list = cols || [];
  const lower: string[] = [];
  const norms: string[] = [];
  for (let i = 0; i < list.length; i++) {
    lower.push(String(list[i] || "").toLowerCase());
    norms.push(normKey(list[i]));
  }
  for (let a = 0; a < aliases.length; a++) {
    const idx = lower.indexOf(String(aliases[a] || "").toLowerCase());
    if (idx >= 0) return list[idx];
  }
  for (let a = 0; a < aliases.length; a++) {
    const want = normKey(aliases[a]);
    if (!want) continue;
    for (let i = 0; i < norms.length; i++) {
      if (norms[i] === want) return list[i];
    }
  }
  return null;
}

export function pickLateInboundLineColumns(dCols: string[]) {
  return {
    qtyOpen: pickCol(dCols, LATE_QTY_OPEN_ALIASES),
    prod: pickCol(dCols, LATE_PROD_ALIASES),
    lineNum: pickCol(dCols, LATE_LINE_NUM_ALIASES),
  };
}

export function lateLineQtySql(qtyOpenCol: string | null) {
  return qtyOpenCol ? sqlMoneyNull("d." + qi(qtyOpenCol)) : "NULL";
}

export function lateLineKey(tenant, po) {
  const tag = text(tenant);
  const poNum = text(po);
  if (!tag || !poNum) return "";
  return tag + "\0" + poNum;
}

export type LateLineAgg = {
  qtyOpen: number;
  prods: string[];
};

/**
 * Qty Open from attached lines. Open $ stays on the header row (openValue).
 * Unmapped / NULL / 0 line qty paints as null so the table shows "—".
 */
export function overlayLateLineDisplay(lineAgg: LateLineAgg | null | undefined) {
  const qty = lineAgg ? numOrNull(lineAgg.qtyOpen) : null;
  const prods = lineAgg && Array.isArray(lineAgg.prods) ? lineAgg.prods : [];
  return {
    qtyOpen: qty != null && qty > 0 ? qty : null,
    products: prods.join(", "),
  };
}

export function aggregateLateLinesByKey(lineRows): Record<string, LateLineAgg> {
  const linesByKey: Record<string, LateLineAgg> = {};
  const rows = lineRows || [];
  for (let i = 0; i < rows.length; i++) {
    const key = lateLineKey(rows[i].tenant_id, rows[i].po_num);
    if (!key) continue;
    if (!linesByKey[key]) linesByKey[key] = { qtyOpen: 0, prods: [] };
    const q = numOrNull(rows[i].qty_open);
    if (q != null && q > 0) {
      linesByKey[key].qtyOpen += q;
      const prod = text(rows[i].prod);
      if (prod && linesByKey[key].prods.indexOf(prod) < 0 && linesByKey[key].prods.length < 4) {
        linesByKey[key].prods.push(prod);
      }
    }
  }
  return linesByKey;
}

/** TRIM $3 tenant bind elements. SQL stays fail-closed tenant_id = ANY($3). */
export function trimLateLineTenantBind(tags) {
  const out = [];
  const list = Array.isArray(tags) ? tags : [];
  for (let i = 0; i < list.length; i++) {
    out.push(String(list[i] == null ? "" : list[i]).trim());
  }
  return out;
}

/**
 * Keep every (tenant, PO) whole or drop it. LIMIT is max+1 so a hit can
 * discard the straddling PO instead of painting a partial qty.
 */
export function completeLateLineRows(lineRows, maxRows) {
  const max = Number(maxRows) > 0 ? Number(maxRows) : LATE_LINE_ROW_MAX;
  const rows = lineRows || [];
  if (rows.length <= max) return { rows: rows, capped: false };
  const cutKey = lateLineKey(rows[max].tenant_id, rows[max].po_num);
  const kept = [];
  for (let i = 0; i < max; i++) {
    if (lateLineKey(rows[i].tenant_id, rows[i].po_num) === cutKey) continue;
    kept.push(rows[i]);
  }
  return { rows: kept, capped: true };
}

export function listedPoPairs(rows) {
  const out: { tenant: string; poNum: string }[] = [];
  const seen: Record<string, boolean> = {};
  const list = rows || [];
  for (let i = 0; i < list.length; i++) {
    const tenant = text(list[i].tenantId || list[i].tenant_id);
    const poNum = text(list[i].poNum || list[i].po_num);
    const key = lateLineKey(tenant, poNum);
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push({ tenant: tenant, poNum: poNum });
  }
  return out;
}

/**
 * Lines for the listed (tenant, PO) pairs only. ORDER BY tenant, PO, line.
 * LIMIT is max+1; callers drop the incomplete last PO via completeLateLineRows.
 */
export function buildLateInboundLineSql(opts) {
  const dPo = opts.dPo;
  const lineOrder = opts.lineNum ? "d." + qi(opts.lineNum) + " ASC NULLS LAST" : "1";
  const max = Number(opts.limit) > 0 ? Number(opts.limit) : LATE_LINE_ROW_MAX;
  const prodIdent = opts.prod ? "d." + qi(opts.prod) : null;
  return (
    "SELECT TRIM(d.tenant_id::text) as tenant_id, TRIM((" +
    dPo +
    ")::text) as po_num, " +
    (prodIdent ? prodIdent + " as prod" : "NULL as prod") +
    ", " +
    (opts.qtySql || "NULL") +
    " as qty_open FROM public.nte_po_d d WHERE TRIM(d.tenant_id::text) = ANY($3::text[]) AND (TRIM(d.tenant_id::text), TRIM((" +
    dPo +
    ")::text)) IN (SELECT TRIM(t.tag), TRIM(t.po_num) FROM unnest($1::text[], $2::text[]) AS t(tag, po_num)) ORDER BY TRIM(d.tenant_id::text), TRIM((" +
    dPo +
    ")::text), " +
    lineOrder +
    " LIMIT " +
    (max + 1)
  );
}
