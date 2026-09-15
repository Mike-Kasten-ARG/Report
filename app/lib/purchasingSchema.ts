// @ts-nocheck
import { getSql } from "./db";

const HEADER_TABLE = "nte_po_h";
const DETAIL_TABLE = "nte_po_d";
const RECEIPT_TABLE = "nte_po_receipts";

const HEADER_ALIASES = {
  poNum: ["po_num", "po#", "ponum", "purchase_order", "po", "ord_num", "order_num"],
  poDate: ["po_date", "date", "ord_date", "order_date", "ent_date", "entered", "po_dt"],
  vendorNum: ["vendor_num", "vend_num", "vend#", "vnum", "vendor#", "vend_no"],
  vendor: ["vname", "vendor_name", "vend_name", "vendor", "name", "vendor_nm", "main_vname", "MAIN.VNAME"],
  buyer: ["buyer", "buyer_name", "buyer_nm", "purch_agent", "buyer_id", "entered_by"],
  branch: ["branch"],
  whse: ["whse", "warehouse", "whse_num", "whse#"],
  status: ["status", "po_status", "stat", "po_stat"],
  openValue: ["open_amt", "open_value", "open_val", "open_dollars", "qty_open_amt"],
  totalValue: ["tot_amt", "total_value", "ord_val", "mdse_amt", "po_amt", "tot_val", "total", "ord_amt"],
  reqDate: ["req_date", "request_date", "reqd_date", "need_date", "required_date"],
  estDel: ["est_del", "est_del_date", "est_date", "promise_date", "prom_date", "eta", "exp_date"],
  loadedAt: ["loaded_at", "extract_ts", "ingested_at"],
};

const DETAIL_ALIASES = {
  poNum: ["PO#", "po#", "po_num", "ponum", "purchase_order", "po"],
  prod: ["PROD", "prod", "prod_num", "item", "sku"],
  prodDesc: ["PROD.DESC", "prod_desc", "desc", "description"],
  qtyOrd: ["QTYORD", "QTY.ORD", "qty_ord", "orig_ord_qty", "qty_ordered", "ord_qty"],
  qtyRcv: ["QTY.RCV", "QTY.REC", "qty_rcv", "qty_rec", "qty_received", "received_qty"],
  qtyOpen: ["QTY.OPEN", "qty_open", "open_qty"],
  price: ["PRICE", "NET.PRICE", "unit_cost", "cost", "net_price"],
  ext: ["LINE.EXT", "EXT.AMT", "ext_amt", "line_ext", "extended", "ext"],
  whse: ["LINE.ITEM.WHSE", "WHSE", "whse", "warehouse"],
  complete: ["COMPLETE", "complete", "closed", "stat", "LINE.STAT", "line_status"],
  lineNum: ["LINE#", "line_num", "seq", "line"],
};

const RECEIPT_ALIASES = {
  poNum: ["po_num", "PO#", "po#", "ponum", "purchase_order", "po"],
  rcvngNum: ["rcvng_num", "rcvng#", "rec_num", "receiving_num", "rec#", "receipt_num", "rcv_num"],
  recDate: ["rec_date", "date", "rcv_date", "receipt_date", "received", "rec_dt"],
  prod: ["prod", "PROD", "prod_num", "item", "sku"],
  qty: ["qty", "QTY", "qty_rcv", "qty_rec", "received_qty"],
  ext: ["ext_amt", "LINE.EXT", "extended", "amt", "rec_amt", "value"],
  vendor: ["vname", "vendor_name", "vendor", "name", "vend_name"],
  vendorNum: ["vendor_num", "vend_num", "vend#"],
  branch: ["branch"],
  whse: ["whse", "warehouse", "LINE.ITEM.WHSE", "whse_num"],
  apInvoice: ["ap_invoice", "ap_inv", "invoice_num", "ap_inv#", "ap_invoice_num", "voucher"],
  loadedAt: ["loaded_at", "extract_ts", "ingested_at"],
};

function pick(cols: string[], aliases: string[]) {
  const lower: string[] = [];
  for (let i = 0; i < cols.length; i++) lower.push(String(cols[i] || "").toLowerCase());
  for (let a = 0; a < aliases.length; a++) {
    const want = String(aliases[a] || "").toLowerCase();
    const idx = lower.indexOf(want);
    if (idx >= 0) return cols[idx];
  }
  return null;
}

function mapFields(cols: string[], aliases: Record<string, string[]>) {
  const out: Record<string, string | null> = {};
  const keys = Object.keys(aliases);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    out[key] = pick(cols, aliases[key]);
  }
  return out;
}

export function qi(name: string) {
  return '"' + String(name).replace(/"/g, '""') + '"';
}

export function sqlMoney(expr: string) {
  return "COALESCE(NULLIF(REGEXP_REPLACE(TRIM((" + expr + ")::text), '[,[:space:]]', '', 'g'), '')::numeric, 0)";
}

export function sqlMoneyNull(expr: string) {
  return "NULLIF(REGEXP_REPLACE(TRIM((" + expr + ")::text), '[,[:space:]]', '', 'g'), '')::numeric";
}

export function sqlDate(expr: string) {
  return (
    "CASE" +
    " WHEN NULLIF(TRIM((" + expr + ")::text), '') IS NULL THEN NULL" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM((" + expr + ")::text)::timestamp::date" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}'), 'MM-DD-YYYY')" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]{8}' THEN to_date(substring(TRIM((" + expr + ")::text) from '^[0-9]{8}'), 'YYYYMMDD')" +
    " ELSE NULL END"
  );
}

export function sqlWhse(expr: string) {
  return (
    "CASE" +
    " WHEN NULLIF(TRIM((" + expr + ")::text), '') IS NULL THEN 'Unknown'" +
    " WHEN TRIM((" + expr + ")::text) ~ '^[0-9]+$' THEN COALESCE(NULLIF(LTRIM(TRIM((" + expr + ")::text), '0'), ''), '0')" +
    " ELSE TRIM((" + expr + ")::text) END"
  );
}

export function sqlText(expr: string, fallback: string) {
  return "COALESCE(NULLIF(TRIM((" + expr + ")::text), ''), '" + fallback + "')";
}

let cached: any = null;

export async function loadPoSchema() {
  if (cached) return cached;
  const sql = getSql();
  const raw = await sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('nte_po_h', 'nte_po_d', 'nte_po_receipts')
    ORDER BY table_name, ordinal_position
  `;
  const rows = Array.isArray(raw) ? raw : raw && raw.rows ? raw.rows : [];
  const byTable: Record<string, string[]> = {};
  byTable[HEADER_TABLE] = [];
  byTable[DETAIL_TABLE] = [];
  byTable[RECEIPT_TABLE] = [];
  for (let i = 0; i < rows.length; i++) {
    const table = String(rows[i].table_name || "");
    const col = String(rows[i].column_name || "");
    if (!byTable[table]) byTable[table] = [];
    if (col && byTable[table].indexOf(col) < 0) byTable[table].push(col);
  }

  const hCols = byTable[HEADER_TABLE] || [];
  const dCols = byTable[DETAIL_TABLE] || [];
  const rCols = byTable[RECEIPT_TABLE] || [];
  const h = mapFields(hCols, HEADER_ALIASES);
  const d = mapFields(dCols, DETAIL_ALIASES);
  const r = mapFields(rCols, RECEIPT_ALIASES);

  const todos: string[] = [];
  if (!hCols.length) todos.push("TODO(backend): public.nte_po_h is not loaded.");
  if (!dCols.length) todos.push("TODO(backend): public.nte_po_d is not loaded.");
  if (!rCols.length) todos.push("TODO(backend): public.nte_po_receipts is not loaded.");

  function miss(table: string, field: string, col: string | null, kpi: string) {
    if (!col) todos.push("TODO(backend): " + table + " has no " + field + " column; " + kpi + " is null.");
  }
  if (hCols.length) {
    miss(HEADER_TABLE, "po_num", h.poNum, "PO identity");
    miss(HEADER_TABLE, "open_amt/open_value", h.openValue, "open PO $");
    miss(HEADER_TABLE, "tot_amt/total_value", h.totalValue, "ordered $");
    miss(HEADER_TABLE, "po_date/date", h.poDate, "YTD ordered / age");
    miss(HEADER_TABLE, "vendor/vname", h.vendor, "vendor rollups");
    miss(HEADER_TABLE, "buyer", h.buyer, "buyer filter");
    miss(HEADER_TABLE, "req_date/est_del", h.reqDate || h.estDel, "overdue / late inbound");
    miss(HEADER_TABLE, "status", h.status, "open status fallback");
  }
  if (dCols.length) {
    miss(DETAIL_TABLE, "qty complete fields", d.qtyOpen || d.qtyRcv || d.complete, "% lines complete");
  }
  if (rCols.length) {
    miss(RECEIPT_TABLE, "rec_date/date", r.recDate, "received $ / lead time");
    miss(RECEIPT_TABLE, "ext_amt", r.ext, "received $");
  }

  cached = {
    headerTable: HEADER_TABLE,
    detailTable: DETAIL_TABLE,
    receiptTable: RECEIPT_TABLE,
    hasHeader: hCols.length > 0,
    hasDetail: dCols.length > 0,
    hasReceipts: rCols.length > 0,
    hCols,
    dCols,
    rCols,
    h,
    d,
    r,
    todos,
  };
  return cached;
}

export async function runSql(text: string, params?: any[]) {
  const sql = getSql() as any;
  const result = typeof sql.query === "function" ? await sql.query(text, params || []) : await sql(text, params || []);
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.rows)) return result.rows;
  return [];
}
