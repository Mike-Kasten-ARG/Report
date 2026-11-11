// @ts-nocheck
import { getSql } from "./db";

const HEADER_TABLE = "nte_po_h";
const DETAIL_TABLE = "nte_po_d";
const RECEIPT_TABLE = "nte_po_receipts";

const HEADER_ALIASES = {
  poNum: ["PO#", "po#", "po_num", "ponum", "purchase_order", "po", "ord_num", "order_num"],
  poDate: ["po_date", "PO.DATE", "ord_date", "order_date", "ent_date", "entered", "po_dt", "date"],
  vendorNum: ["vendor_num", "vend_num", "VEND#", "vend#", "vnum", "vendor#", "vend_no", "PRIMARY.VENDOR"],
  vendor: ["vname", "VNAME", "MAIN.VNAME", "vendor_name", "vend_name", "vendor", "vendor_nm", "name"],
  buyer: [
    "buyer",
    "BUYER",
    "BUYER#",
    "BUYER.NAME",
    "BUYER.NM",
    "buyer_name",
    "buyer_nm",
    "buyer_id",
    "buyer_cd",
    "buyer_code",
    "po_buyer",
    "PO.BUYER",
    "purch_agent",
    "PURCH.AGENT",
    "entered_by",
    "ord_entby",
    "ORD.ENTBY",
    "ENT.BY",
    "writer",
    "writer_name",
  ],
  branch: ["branch", "BRANCH"],
  whse: ["whse", "WHSE", "warehouse", "whse_num", "WHSE#", "whse#", "LINE.ITEM.WHSE"],
  status: ["status", "STATUS", "po_status", "PO.STAT", "PO.STATUS", "po_stat", "stat"],
  openValue: [
    "OPEN.AMT",
    "open_amt",
    "open.amt",
    "OPENAMT",
    "open_value",
    "OPEN.VAL",
    "open_val",
    "open_dollars",
    "OPEN.DOLLARS",
    "qty_open_amt",
    "QTY.OPEN.AMT",
    "OPEN.EXT",
  ],
  totalValue: [
    "TOT.AMT",
    "tot_amt",
    "tot.amt",
    "TOTAMT",
    "total_value",
    "TOTAL.VAL",
    "ord_val",
    "ORD.VAL",
    "mdse_amt",
    "MDSE.AMT",
    "po_amt",
    "PO.AMT",
    "tot_val",
    "TOT.VAL",
    "ord_amt",
    "ORD.AMT",
    "NET.AMT",
    "total",
  ],
  reqDate: [
    "REQ.DATE",
    "req_date",
    "req.date",
    "request_date",
    "reqd_date",
    "REQD.DATE",
    "need_date",
    "NEED.DATE",
    "required_date",
    "due_date",
    "DUE.DATE",
  ],
  estDel: [
    "EST.DEL",
    "est_del",
    "est.del",
    "EST.DEL.DATE",
    "est_del_date",
    "est_date",
    "EST.DATE",
    "promise_date",
    "PROM.DATE",
    "prom_date",
    "eta",
    "ETA.DATE",
    "exp_date",
    "EXP.DEL",
    "DEL.DATE",
  ],
  loadedAt: ["loaded_at", "extract_ts", "ingested_at"],
};

const DETAIL_ALIASES = {
  poNum: ["PO#", "po#", "po_num", "ponum", "purchase_order", "po"],
  prod: ["PROD", "prod", "product", "prod_num", "item", "sku"],
  prodDesc: ["PROD.DESC", "prod_desc", "desc", "description"],
  qtyOrd: ["ORIG.ORD.QTY", "QTYORD", "QTY.ORD", "qty_ord", "orig_ord_qty", "qty_ordered", "ord_qty", "ORD.QTY", "QTY.ORDERED"],
  qtyRcv: ["QTY.RCV", "QTY.REC", "QTYRCV", "qty_rcv", "qty_rec", "qty_received", "received_qty", "REC.QTY", "QTY.SHP"],
  qtyOpen: ["QTY.OPEN", "qty_open", "open_qty", "OPEN.QTY", "QTY.BO", "actbal_due", "bal_due", "balance_due"],
  price: ["PRICE", "NET.PRICE", "UNIT.COST", "unit_cost", "UNIT.PR", "cost", "net_price"],
  ext: ["LINE.EXT", "EXT.AMT", "COST.EXT", "ext_amt", "line_ext", "extended", "NET.EXT", "ext"],
  whse: ["LINE.ITEM.WHSE", "WHSE", "whse", "warehouse"],
  complete: ["COMPLETE", "LINE.FILLED", "complete", "closed", "FILLED", "LINE.STAT", "line_status", "stat"],
  lineNum: ["LINE#", "line_num", "seq", "line", "line_cnt", "LINE.CNT"],
};

const DETAIL_FUZZY = {
  qtyOrd: [["orig", "qty"], ["qty", "ord"], ["ord", "qty"]],
  qtyRcv: [["qty", "rcv"], ["qty", "rec"], ["qty", "shp"]],
  qtyOpen: [["qty", "open"], ["open", "qty"]],
  complete: [["complete"], ["filled"], ["line", "stat"]],
  ext: [["line", "ext"], ["ext", "amt"], ["cost", "ext"], ["extended"]],
};

const RECEIPT_ALIASES = {
  poNum: ["PO#", "po#", "po_num", "ponum", "purchase_order", "po"],
  rcvngNum: ["rcvng_num", "RCVNG#", "rcvng#", "rec_num", "receiving_num", "REC#", "rec#", "receipt_num", "rcv_num"],
  recDate: ["rec_date", "REC.DATE", "RCV.DATE", "receipt_date", "rcv_date", "received", "rec_dt", "POST.DATE", "date"],
  prod: ["PROD", "prod", "prod_num", "item", "sku"],
  qty: ["QTY.RCV", "QTY.REC", "QTYRCV", "REC.QTY", "qty_rcv", "qty_rec", "received_qty", "QTY.SHP", "QTY", "qty"],
  ext: ["EXT.AMT", "ext_amt", "LINE.EXT", "COST.EXT", "NET.EXT", "REC.AMT", "extended", "rec_amt", "rec_ext", "value"],
  cost: ["UNIT.COST", "unit_cost", "UNIT.PR", "NET.PRICE", "PRICE", "cost", "LASTPO.COST"],
  vendor: ["vname", "VNAME", "MAIN.VNAME", "vendor_name", "vendor", "vend_name", "name"],
  vendorNum: ["vendor_num", "vend_num", "VEND#", "vend#"],
  branch: ["branch", "BRANCH"],
  whse: ["whse", "WHSE", "warehouse", "LINE.ITEM.WHSE", "whse_num"],
  apInvoice: ["ap_invoice", "AP.INVOICE", "AP.INV", "ap_inv", "invoice_num", "AP.INV#", "ap_inv#", "ap_invoice_num", "voucher"],
  loadedAt: ["loaded_at", "extract_ts", "ingested_at"],
};

function norm(name: string) {
  return String(name || "")
    .toLowerCase()
    .replace(/#/g, "num")
    .replace(/[^a-z0-9]+/g, "");
}

function skipFuzzy(col: string) {
  const n = norm(col);
  return n === "tenantid" || n === "loadedat" || n === "extractts" || n === "ingestedat";
}

function pick(cols: string[], aliases: string[], used: Record<string, boolean>) {
  const lower: string[] = [];
  const norms: string[] = [];
  for (let i = 0; i < cols.length; i++) {
    lower.push(String(cols[i] || "").toLowerCase());
    norms.push(norm(cols[i]));
  }
  for (let a = 0; a < aliases.length; a++) {
    const want = String(aliases[a] || "").toLowerCase();
    const idx = lower.indexOf(want);
    if (idx >= 0 && !used[cols[idx]]) return cols[idx];
  }
  for (let a = 0; a < aliases.length; a++) {
    const want = norm(aliases[a]);
    if (!want) continue;
    for (let i = 0; i < norms.length; i++) {
      if (norms[i] === want && !used[cols[i]]) return cols[i];
    }
  }
  return null;
}

function pickContains(cols: string[], used: Record<string, boolean>, groups: string[][]) {
  for (let i = 0; i < cols.length; i++) {
    if (used[cols[i]] || skipFuzzy(cols[i])) continue;
    const n = norm(cols[i]);
    if (!n) continue;
    for (let g = 0; g < groups.length; g++) {
      let ok = true;
      for (let p = 0; p < groups[g].length; p++) {
        if (n.indexOf(groups[g][p]) < 0) {
          ok = false;
          break;
        }
      }
      if (ok) return cols[i];
    }
  }
  return null;
}

function mapFields(cols: string[], aliases: Record<string, string[]>) {
  const out: Record<string, string | null> = {};
  const used: Record<string, boolean> = {};
  const keys = Object.keys(aliases);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const col = pick(cols, aliases[key], used);
    out[key] = col;
    if (col) used[col] = true;
  }
  return { fields: out, used: used };
}

function fillFuzzy(cols: string[], fields: Record<string, string | null>, used: Record<string, boolean>, rules: Record<string, string[][]>) {
  const keys = Object.keys(rules);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (fields[key]) continue;
    const col = pickContains(cols, used, rules[key]);
    if (col) {
      fields[key] = col;
      used[col] = true;
    }
  }
}

export function qi(name: string) {
  return '"' + String(name).replace(/"/g, '""') + '"';
}

export function sqlMoney(expr: string) {
  return "COALESCE(NULLIF(REPLACE(REPLACE(TRIM((" + expr + ")::text), ',', ''), ' ', ''), '')::numeric, 0)";
}

export function sqlMoneyNull(expr: string) {
  return "NULLIF(REPLACE(REPLACE(TRIM((" + expr + ")::text), ',', ''), ' ', ''), '')::numeric";
}

/** Live nte_po_d has actbal_due / product / net_price, not Eclipse QTY.OPEN / PROD / LINE.EXT. */
export function pickPoDetailFields(cols: string[]) {
  const dMap = mapFields(cols, DETAIL_ALIASES);
  fillFuzzy(cols, dMap.fields, dMap.used, DETAIL_FUZZY);
  return dMap.fields;
}

export function poDetailQtyOpenSql(qtyOpenExpr: string | null) {
  return qtyOpenExpr ? sqlMoneyNull(qtyOpenExpr) : "NULL";
}

/** Prefer a stored line ext; otherwise qty open × net price (actbal_due * net_price on nte_po_d). */
export function poDetailOpenExtSql(qtyOpenExpr: string | null, priceExpr: string | null, extExpr: string | null) {
  if (extExpr) return sqlMoneyNull(extExpr);
  if (qtyOpenExpr && priceExpr) return "(" + sqlMoneyNull(qtyOpenExpr) + " * " + sqlMoneyNull(priceExpr) + ")";
  return "NULL";
}

export { sqlDate } from "./sqlDate";

export function sqlWhse(expr: string) {
  const trimmed = "TRIM((" + expr + ")::text)";
  // Whole value is digits. A `$` end-anchor is counted as a bind parameter by Neon.
  return (
    "CASE" +
    " WHEN NULLIF(" + trimmed + ", '') IS NULL THEN 'Unknown'" +
    " WHEN " + trimmed + " ~ '^[0-9]+' AND " + trimmed + " !~ '[^0-9]' THEN COALESCE(NULLIF(LTRIM(" + trimmed + ", '0'), ''), '0')" +
    " ELSE " + trimmed + " END"
  );
}

export function sqlText(expr: string, fallback: string) {
  return "COALESCE(NULLIF(TRIM((" + expr + ")::text), ''), '" + fallback + "')";
}

export function receiptAmountSql(schema: any) {
  const extName = schema && schema.r && schema.r.ext;
  if (extName) return sqlMoney("r." + qi(extName));
  const qtyName = schema && schema.r && schema.r.qty;
  const costName = schema && schema.r && schema.r.cost;
  if (qtyName && costName) return "(" + sqlMoney("r." + qi(qtyName)) + " * " + sqlMoney("r." + qi(costName)) + ")";
  return null;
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
  const hMap = mapFields(hCols, HEADER_ALIASES);
  const rMap = mapFields(rCols, RECEIPT_ALIASES);
  const h = hMap.fields;
  const d = pickPoDetailFields(dCols);
  const r = rMap.fields;

  fillFuzzy(hCols, h, hMap.used, {
    openValue: [["open", "amt"], ["open", "val"], ["open", "dol"], ["open", "ext"]],
    totalValue: [["tot", "amt"], ["total", "val"], ["total", "amt"], ["mdse", "amt"], ["ord", "val"], ["po", "amt"], ["ord", "amt"], ["net", "amt"]],
    buyer: [["buyer"], ["purch", "agent"]],
    reqDate: [["req", "date"], ["need", "date"], ["due", "date"], ["required"]],
    estDel: [["est", "del"], ["prom", "date"], ["eta"], ["exp", "del"], ["del", "date"]],
  });
  fillFuzzy(rCols, r, rMap.used, {
    qty: [["qty", "rcv"], ["qty", "rec"], ["rec", "qty"], ["qty", "shp"], ["qty"]],
    ext: [["ext", "amt"], ["line", "ext"], ["cost", "ext"], ["net", "ext"], ["rec", "amt"], ["rec", "ext"]],
    cost: [["unit", "cost"], ["unit", "pr"], ["net", "price"]],
  });

  const recAmtReady = !!(r.ext || (r.qty && r.cost));
  const lineCompleteReady = !!(d.qtyOpen || d.qtyRcv || d.complete || (d.qtyOrd && d.qtyRcv));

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
    miss(HEADER_TABLE, "vendor/vname", h.vendor || h.vendorNum, "vendor rollups");
    miss(HEADER_TABLE, "buyer", h.buyer, "buyer filter");
    miss(HEADER_TABLE, "req_date/est_del", h.reqDate || h.estDel, "overdue / late inbound");
  }
  if (dCols.length) {
    miss(DETAIL_TABLE, "qty complete fields", lineCompleteReady ? "ok" : null, "% lines complete");
  }
  if (rCols.length) {
    miss(RECEIPT_TABLE, "rec_date/date", r.recDate, "received $ / lead time");
    miss(RECEIPT_TABLE, "ext_amt", recAmtReady ? "ok" : null, "received $");
  }

  cached = {
    headerTable: HEADER_TABLE,
    detailTable: DETAIL_TABLE,
    receiptTable: RECEIPT_TABLE,
    hasHeader: hCols.length > 0,
    hasDetail: dCols.length > 0,
    // Schema presence only. Empty-state / $0 YTD uses tenant-scoped COUNT, not this flag.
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
