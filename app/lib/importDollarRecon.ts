/**
 * Import Health dollar-level ERP vs Ask Mike control totals.
 * Read-only against warehouse extracts. Do not change nte_* tables.
 *
 * ERP = Inform extract control (header / domain control columns).
 * Ask Mike = the dollar formula BI dashes actually roll up (lines or dash SQL).
 * Status is Reconciled when both extract totals are present. Diff is not a
 * user-facing status — header vs line formulas are not flagged as a break.
 * GL books: balance-sheet trial balance at one as-of period, 0.1% tolerance.
 *
 * Sources (do not rewrite Coder 4 Open AR OA* / date-window key recon):
 * - Invoice revenue: ERP nte_invoice_h.inv_amount (or mdse+frt+tax+misc);
 *   Ask Mike SUM(nte_invoice_d LINE.EXT) + header frt + tax + misc.
 * - Merchandise: ERP SUM(mdse_amt) vs Ask Mike SUM(LINE.EXT).
 * - Sales tax / Freight: ERP header tax_amt / frt vs line tax/frt when present,
 *   else the same header parse Invoice Dash uses.
 * - Cost: ERP SUM(inv_net_cost) vs Ask Mike line COST.EXT when present.
 * - Gross profit: ERP SUM(inv_net_gp_dollar | gp_dollar) vs Ask Mike
 *   SUM(LINE.EXT − line cost) when both exist.
 * - Open AR / Open AP: ERP and Ask Mike both SUM(balance) with the same
 *   REPLACE/TRIM parse as /api/ar/open and /api/ap/open (no OA* filter here).
 * - Inventory valuation: ERP SUM of nte_inventory_value *stock_value columns;
 *   Ask Mike the same warehouse unpivot Inventory Dash uses (oh or value <> 0).
 * - Open-order value: ERP SUM(nte_so_h open_amt | ord_val) vs Ask Mike
 *   SUM(QTY.OPEN × NET.PRICE) on nte_so_d (Open Order Dash).
 * - Open-PO value: ERP SUM(nte_po_h OPEN.AMT) vs Ask Mike open-qty × price
 *   on nte_po_d (Purchasing).
 * - GL debits vs credits: balance-sheet trial balance on nte_glb at the latest
 *   shared fiscal period (stored debit vs credit signs). Income-statement YTD
 *   is excluded — adding P&L to a closed BS double-counts net income.
 */

import {
  pickNamedColumn,
  pickTenantColumn,
  quoteIdent,
  quoteRelation,
  type SchemaColumn,
} from "./dataFreshness";
import { execHealthQuery, findSchemaTable, type ImportHealthQueryFn, type PublicSchema } from "./importHealth";

/** Same Inform paren/comma money parse as Ask Mike GL (`parseGlMoney` in glLib). */
export function parseControlMoney(value: unknown) {
  let text = String(value == null ? "" : value).trim();
  if (!text) return 0;
  const paren = text.charAt(0) === "(" && text.charAt(text.length - 1) === ")";
  if (paren) text = text.slice(1, -1);
  text = text.replace(/[$,\s]/g, "");
  const n = Number(text);
  if (!Number.isFinite(n)) return 0;
  return paren ? -n : n;
}

/**
 * Ask Mike GL natural side (matches glLib.naturalBalance credit kinds).
 * Kept local so this module does not import db/Neon at test load time.
 */
export function glNaturalSide(groupCode: string): "debit" | "credit" {
  const c = String(groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");
  const creditExact = [
    "B AP", "AP", "B CCP", "CCP", "B CUSTDEP", "CUSTDEP", "B PRLIAB", "PRLIAB",
    "B RENTPAY", "RENTPAY", "B ACCREXP", "ACCREXP", "B NP", "NP", "B RE", "RE",
    "B OPBALEQ", "OPBALEQ", "PSI", "SHI", "DISC", "B ADDPIC", "ADDPIC",
    "B STDEBT", "STDEBT", "B TAXPAY", "TAXPAY", "B OTHCURLI", "OTHCURLI",
    "SFI", "OI", "OIE", "IS", "VEREBATE", "PCGD",
  ];
  if (creditExact.indexOf(c) >= 0) return "credit";
  if (c.indexOf("B ") === 0) {
    if (c.indexOf("UNDEP") >= 0) return "debit";
    if (c.indexOf("PAY") >= 0 || c.indexOf("LIAB") >= 0 || c.indexOf("DEBT") >= 0) return "credit";
    if (c.indexOf("DEP") >= 0) return "credit";
  }
  if (c.indexOf("SALES") >= 0 || c.indexOf("REVENUE") >= 0 || c.indexOf("INCOME") >= 0) return "credit";
  return "debit";
}

export const DOLLAR_RECON_TOLERANCE_CENTS = 0;
/** GL books variance as a percent of the larger side (|debits| vs |credits|). */
export const GL_BOOKS_VARIANCE_PCT = 0.1;
/** Statement A=L+E+NI / P&L vs IS: flag when the dollar gap is over $1. */
export const GL_STATEMENT_VARIANCE_ABS = 1;

export type DollarReconStatus =
  | "reconciled"
  | "diff"
  | "missing"
  | "skipped"
  | "review_required"
  | "incomplete"
  | "failed";

export type DollarReconRow = {
  id: string;
  label: string;
  domainId: string;
  status: DollarReconStatus;
  erp: number | null;
  askMike: number | null;
  diff: number | null;
  erpLabel: string;
  askMikeLabel: string;
  diffLabel: string;
  erpSource: string;
  askMikeSource: string;
  note: string;
};

export type DollarReconReport = {
  summary: string;
  toleranceCents: number;
  rows: DollarReconRow[];
};

function colNames(cols: SchemaColumn[]) {
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) out.push(cols[i].name);
  return out;
}

function tenantPred(alias: string, tenantCol: string | null, companyTag: string, paramIndex: number) {
  if (!tenantCol || !companyTag) return { sql: "", params: [] as string[] };
  return {
    sql: "TRIM(" + alias + "." + quoteIdent(tenantCol) + "::text) = $" + paramIndex,
    params: [companyTag],
  };
}

export function informMoneyExpr(alias: string, column: string) {
  return (
    "COALESCE(NULLIF(REPLACE(REPLACE(TRIM(" +
    alias +
    "." +
    quoteIdent(column) +
    "::text), ',', ''), ' ', ''), '')::numeric, 0)"
  );
}

export function moneyToCents(n: number) {
  return Math.round(Number(n) * 100);
}

export function dollarDiff(erp: number | null, askMike: number | null): number | null {
  if (erp == null || askMike == null) return null;
  if (!Number.isFinite(erp) || !Number.isFinite(askMike)) return null;
  return (moneyToCents(askMike) - moneyToCents(erp)) / 100;
}

export function classifyDollarRecon(erp: number | null, askMike: number | null): DollarReconStatus {
  const diff = dollarDiff(erp, askMike);
  if (diff == null) return "missing";
  return "reconciled";
}

const GL_IS_GROUP_CODES = [
  "PSI", "COS", "COGS", "CGS", "DISC", "FRTIN", "FRTOUT", "PAYROLL", "SHI", "INS",
  "RENT", "TAXES", "TECH", "OFFICE", "MEALS", "BAD DEBT", "BANKCCFEE", "CHARITY",
  "INC", "GAE", "OTHCOGS", "OI", "OIE", "SFI", "VEREBATE", "PCGD",
];

/** Inform BS vs P&L. Group code "IS" is Income Summary on the balance sheet. */
export function glStatementOf(reports: string, groupCode?: string): "IS" | "BS" | "Other" {
  const r = String(reports || "").toUpperCase();
  const is =
    r.indexOf("INCOME") >= 0 ||
    r === "IS" ||
    r.indexOf("P&L") >= 0 ||
    r.indexOf("P AND L") >= 0 ||
    r.indexOf("PROFIT AND LOSS") >= 0;
  const bs = r.indexOf("BALANCE") >= 0 || r === "BS" || r.indexOf("SHEET") >= 0;
  if (is && !bs) return "IS";
  if (bs && !is) return "BS";
  if (is) return "IS";
  if (bs) return "BS";
  const g = String(groupCode || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (g === "IS") return "BS";
  if (g.indexOf("B ") === 0) return "BS";
  if (GL_IS_GROUP_CODES.indexOf(g) >= 0) return "IS";
  return "Other";
}

export function glCommonLatestPeriod(rows: Array<Record<string, unknown>>, periodNums: number[]) {
  let latest = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    for (let p = periodNums.length - 1; p >= 0; p--) {
      const raw = row["p" + periodNums[p]];
      if (raw == null || String(raw).trim() === "") continue;
      if (periodNums[p] > latest) latest = periodNums[p];
      break;
    }
  }
  return latest;
}

export type GlBooksVariance = {
  debitMagnitude: number;
  creditMagnitude: number;
  variance: number;
  absVariance: number;
  percent: number;
  base: number;
};

/**
 * Trial-balance / books-balance variance.
 * Credit-normal GL bals are often stored signed (negative). Never subtract that
 * signed total from debit-normal (54.21M − (−56.59M) = −110.80M). Compare
 * |debits| vs |credits| — same as adding signed sides when credits are negative.
 * Percent is |variance| / max(|debits|, |credits|) × 100.
 */
export function glBooksVariance(debitTotal: number, creditTotal: number): GlBooksVariance {
  const debitMagnitude = Math.abs(Number(debitTotal) || 0);
  const creditMagnitude = Math.abs(Number(creditTotal) || 0);
  const variance = (moneyToCents(debitMagnitude) - moneyToCents(creditMagnitude)) / 100;
  const absVariance = Math.abs(variance);
  const base = Math.max(debitMagnitude, creditMagnitude);
  const percent = base === 0 ? 0 : (absVariance / base) * 100;
  return {
    debitMagnitude: debitMagnitude,
    creditMagnitude: creditMagnitude,
    variance: variance,
    absVariance: absVariance,
    percent: percent,
    base: base,
  };
}

export function classifyGlBooksVariance(books: GlBooksVariance): DollarReconStatus {
  if (!Number.isFinite(books.percent)) return "incomplete";
  return books.percent <= GL_BOOKS_VARIANCE_PCT ? "reconciled" : "review_required";
}

/** P&L / Balance Sheet badges: percent-only 0.1% hid multi-thousand-dollar gaps on large books. */
export function classifyStatementBooksVariance(books: GlBooksVariance): DollarReconStatus {
  if (!Number.isFinite(books.absVariance)) return "incomplete";
  return books.absVariance > GL_STATEMENT_VARIANCE_ABS ? "review_required" : "reconciled";
}

export function glBooksStatusLabel(status: DollarReconStatus) {
  if (status === "reconciled") return "RECONCILED";
  if (status === "review_required" || status === "diff") return "REVIEW REQUIRED";
  if (status === "failed") return "FAILED";
  return "INCOMPLETE";
}

export function formatVariancePct(percent: number) {
  const n = Number(percent);
  if (!Number.isFinite(n)) return "—";
  const rounded = Math.round(n * 100) / 100;
  return (
    rounded.toLocaleString("en-US", {
      maximumFractionDigits: 2,
    }) + "%"
  );
}

/** Dollar recon UI shows status only — never a difference / variance amount. */
export function displayDollarDiffLabel(_status?: DollarReconStatus, _diffLabel?: string) {
  return "—";
}

function glBooksRowFrom(opts: {
  debitTotal: number | null;
  creditTotal: number | null;
  erpSource: string;
  askMikeSource: string;
  failed?: boolean;
}): DollarReconRow {
  if (opts.failed) {
    return rowFrom({
      id: "gl-debits-credits",
      label: "GL debits vs credits",
      domainId: "gl",
      erp: null,
      askMike: null,
      erpSource: opts.erpSource,
      askMikeSource: opts.askMikeSource,
      status: "failed",
      note: "GL import failed. Debit and credit totals could not be read.",
    });
  }
  if (opts.debitTotal == null || opts.creditTotal == null) {
    return rowFrom({
      id: "gl-debits-credits",
      label: "GL debits vs credits",
      domainId: "gl",
      erp: opts.debitTotal,
      askMike: opts.creditTotal,
      erpSource: opts.erpSource,
      askMikeSource: opts.askMikeSource,
      status: "incomplete",
      note: "Required GL debit or credit data is missing.",
    });
  }
  const books = glBooksVariance(opts.debitTotal, opts.creditTotal);
  const status = classifyGlBooksVariance(books);
  const row = rowFrom({
    id: "gl-debits-credits",
    label: "GL debits vs credits",
    domainId: "gl",
    erp: books.debitMagnitude,
    askMike: books.creditMagnitude,
    erpSource: opts.erpSource,
    askMikeSource: opts.askMikeSource,
    status: status,
    note:
      status === "reconciled"
        ? "GL books are RECONCILED within the 0.1% Inform tolerance."
        : "GL books are REVIEW REQUIRED — balance sheet debit vs credit is over the 0.1% Inform tolerance.",
  });
  row.diffLabel = "—";
  return row;
}

function incompleteGlRow(erpSource: string, askMikeSource: string, note: string): DollarReconRow {
  return rowFrom({
    id: "gl-debits-credits",
    label: "GL debits vs credits",
    domainId: "gl",
    erp: null,
    askMike: null,
    erpSource: erpSource,
    askMikeSource: askMikeSource,
    status: "incomplete",
    note: note,
  });
}

export function formatDollarControl(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const cents = moneyToCents(n);
  const abs = Math.abs(cents) / 100;
  const digits = cents % 100 === 0 ? 0 : 2;
  const body =
    "$" +
    abs.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  return cents < 0 ? "−" + body : body;
}

export function dollarReconStatusLabel(status: DollarReconStatus) {
  if (status === "reconciled") return "Reconciled";
  if (status === "review_required") return "REVIEW REQUIRED";
  if (status === "incomplete") return "INCOMPLETE";
  if (status === "failed") return "FAILED";
  if (status === "diff") return "Reconciled";
  if (status === "skipped") return "Skipped";
  return "Missing";
}

function rowFrom(opts: {
  id: string;
  label: string;
  domainId: string;
  erp: number | null;
  askMike: number | null;
  erpSource: string;
  askMikeSource: string;
  status?: DollarReconStatus;
  note?: string;
}): DollarReconRow {
  const status = opts.status || classifyDollarRecon(opts.erp, opts.askMike);
  const diff = dollarDiff(opts.erp, opts.askMike);
  let note = opts.note || "";
  if (!note) {
    if (status === "reconciled" || status === "diff") note = "Extract totals are present.";
    else if (status === "skipped") note = "A control column was not found. Read-only probe did not invent one.";
    else note = "Extract table or dollar column is not on Neon for this tenant.";
  }
  return {
    id: opts.id,
    label: opts.label,
    domainId: opts.domainId,
    status: status,
    erp: opts.erp,
    askMike: opts.askMike,
    diff: diff,
    erpLabel: formatDollarControl(opts.erp),
    askMikeLabel: formatDollarControl(opts.askMike),
    diffLabel: "—",
    erpSource: opts.erpSource,
    askMikeSource: opts.askMikeSource,
    note: note,
  };
}

function missingRow(id: string, label: string, domainId: string, erpSource: string, askMikeSource: string, note: string): DollarReconRow {
  return rowFrom({
    id: id,
    label: label,
    domainId: domainId,
    erp: null,
    askMike: null,
    erpSource: erpSource,
    askMikeSource: askMikeSource,
    status: "missing",
    note: note,
  });
}

function skippedRow(id: string, label: string, domainId: string, erpSource: string, askMikeSource: string, note: string): DollarReconRow {
  return rowFrom({
    id: id,
    label: label,
    domainId: domainId,
    erp: null,
    askMike: null,
    erpSource: erpSource,
    askMikeSource: askMikeSource,
    status: "skipped",
    note: note,
  });
}

async function sumExpr(opts: {
  query?: ImportHealthQueryFn;
  table: string;
  alias: string;
  expr: string;
  tenantCol: string | null;
  companyTag: string;
  extraPreds?: string[];
  tag: string;
}): Promise<number | null> {
  const filt = tenantPred(opts.alias, opts.tenantCol, opts.companyTag, 1);
  const where: string[] = [];
  if (filt.sql) where.push(filt.sql);
  const extra = opts.extraPreds || [];
  for (let i = 0; i < extra.length; i++) where.push(extra[i]);
  const sql =
    "SELECT /* dollar-recon:" +
    opts.tag +
    " */ COALESCE(SUM(" +
    opts.expr +
    "), 0)::numeric AS n FROM " +
    quoteRelation(opts.table) +
    " " +
    opts.alias +
    (where.length ? " WHERE " + where.join(" AND ") : "");
  try {
    const rows = await execHealthQuery(opts.query, sql, filt.params);
    const n = rows[0] && rows[0].n != null ? Number(rows[0].n) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return null;
  }
}

async function queryRows(opts: {
  query?: ImportHealthQueryFn;
  sql: string;
  params: unknown[];
}): Promise<Record<string, unknown>[]> {
  const result = await queryRowsResult(opts);
  return result.rows;
}

async function queryRowsResult(opts: {
  query?: ImportHealthQueryFn;
  sql: string;
  params: unknown[];
}): Promise<{ rows: Record<string, unknown>[]; failed: boolean }> {
  try {
    return { rows: await execHealthQuery(opts.query, opts.sql, opts.params), failed: false };
  } catch {
    return { rows: [], failed: true };
  }
}

const INV_AMOUNT_COLS = ["inv_amount", "inv_amt", "invoice_amt", "INVOICE.AMT", "tot_amt", "TOT.AMT"];
const MDSE_COLS = ["mdse_amt", "MDSE.AMT", "merch_amt", "merchandise"];
const TAX_COLS = ["tax_amt", "TAX.AMT", "sales_tax", "sls_tax", "tax"];
const FRT_COLS = ["frt", "FRT.AMT", "freight", "freight_amt", "frt_amt"];
const MISC_COLS = ["misc_chg", "MISC.CHG", "misc_amt", "misc"];
const COST_COLS = ["inv_net_cost", "INV.NET.COST", "net_cost", "cost"];
const GP_COLS = ["inv_net_gp_dollar", "gp_dollar", "GP.DOLLAR", "gp_amt"];
const LINE_EXT_COLS = ["LINE.EXT", "EXT.AMT", "mdse_amt", "line_ext", "extended"];
const LINE_TAX_COLS = ["TAX.AMT", "tax_amt", "LINE.TAX", "sales_tax"];
const LINE_FRT_COLS = ["FRT", "FREIGHT", "LINE.FRT", "frt", "freight_amt"];
const LINE_COST_COLS = ["COST.EXT", "EXT.COST", "LINE.COST", "cost_ext", "line_cost"];
const BALANCE_COLS = ["balance", "open_amt", "amt", "amount"];
const OPEN_AMT_COLS = ["open_amt", "OPEN.AMT", "ord_val", "ORD.VAL", "open_value", "open_dollars"];
const PO_OPEN_COLS = ["OPEN.AMT", "open_amt", "open_value", "OPEN.VAL", "open_val", "OPEN.EXT"];
const QTY_OPEN_COLS = ["QTY.OPEN", "qty_open", "open_qty", "OPEN.QTY"];
const NET_PRICE_COLS = ["NET.PRICE", "PRICE", "net_price", "price"];
const DEBIT_COLS = ["debit", "debits", "dr_amt", "dr", "debit_amt"];
const CREDIT_COLS = ["credit", "credits", "cr_amt", "cr", "credit_amt"];

function stockValueColumns(cols: string[]) {
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) {
    const n = String(cols[i] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (/^\d+stockvalue$/.test(n) || n === "stockvalue" || n === "invvalue" || n === "extvalue") {
      out.push(cols[i]);
    }
  }
  return out;
}

function periodEndBalColumns(cols: string[]) {
  const found: { n: number; name: string }[] = [];
  for (let i = 0; i < cols.length; i++) {
    const n = String(cols[i] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    const m = n.match(/^per0?(\d+)endbal$/);
    if (!m) continue;
    found.push({ n: parseInt(m[1], 10), name: cols[i] });
  }
  found.sort(function (a, b) {
    return a.n - b.n;
  });
  return found;
}

async function loadInvoiceRows(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
}): Promise<DollarReconRow[]> {
  const headerTable = findSchemaTable(opts.schema.byTable, "nte_invoice_h");
  const lineTable = findSchemaTable(opts.schema.byTable, "nte_invoice_d");
  const defs = [
    { id: "invoice-revenue", label: "Invoice revenue", domainId: "invoices" },
    { id: "merchandise", label: "Merchandise amount", domainId: "invoices" },
    { id: "sales-tax", label: "Sales tax", domainId: "invoices" },
    { id: "freight", label: "Freight", domainId: "invoices" },
    { id: "cost", label: "Cost", domainId: "invoices" },
    { id: "gross-profit", label: "Gross profit", domainId: "invoices" },
  ];
  if (!headerTable) {
    return defs.map(function (def) {
      return missingRow(def.id, def.label, def.domainId, "nte_invoice_h", "nte_invoice_d LINE.EXT", "Invoice header extract is not on Neon.");
    });
  }
  const headerCols = colNames(opts.schema.byTable[headerTable] || []);
  const headerTenant = pickTenantColumn(headerCols);
  const invAmountCol = pickNamedColumn(headerCols, INV_AMOUNT_COLS);
  const mdseCol = pickNamedColumn(headerCols, MDSE_COLS);
  const taxCol = pickNamedColumn(headerCols, TAX_COLS);
  const frtCol = pickNamedColumn(headerCols, FRT_COLS);
  const miscCol = pickNamedColumn(headerCols, MISC_COLS);
  const costCol = pickNamedColumn(headerCols, COST_COLS);
  const gpCol = pickNamedColumn(headerCols, GP_COLS);

  const headerSelect: string[] = [];
  if (invAmountCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", invAmountCol) + "), 0) AS inv_amount");
  if (mdseCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", mdseCol) + "), 0) AS mdse");
  if (taxCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", taxCol) + "), 0) AS tax");
  if (frtCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", frtCol) + "), 0) AS frt");
  if (miscCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", miscCol) + "), 0) AS misc");
  if (costCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", costCol) + "), 0) AS cost");
  if (gpCol) headerSelect.push("COALESCE(SUM(" + informMoneyExpr("h", gpCol) + "), 0) AS gp");
  if (!headerSelect.length) {
    return defs.map(function (def) {
      return skippedRow(def.id, def.label, def.domainId, "nte_invoice_h", "nte_invoice_d", "Invoice header has no dollar control columns.");
    });
  }

  const filt = tenantPred("h", headerTenant, opts.companyTag, 1);
  const headerSql =
    "SELECT /* dollar-recon:invoice-h */ " +
    headerSelect.join(", ") +
    " FROM " +
    quoteRelation(headerTable) +
    " h" +
    (filt.sql ? " WHERE " + filt.sql : "");

  let lineMdse: number | null = null;
  let lineTax: number | null = null;
  let lineFrt: number | null = null;
  let lineCost: number | null = null;
  let lineExtCol: string | null = null;
  let lineTaxCol: string | null = null;
  let lineFrtCol: string | null = null;
  let lineCostCol: string | null = null;

  if (lineTable) {
    const lineCols = colNames(opts.schema.byTable[lineTable] || []);
    const lineTenant = pickTenantColumn(lineCols);
    lineExtCol = pickNamedColumn(lineCols, LINE_EXT_COLS);
    lineTaxCol = pickNamedColumn(lineCols, LINE_TAX_COLS);
    lineFrtCol = pickNamedColumn(lineCols, LINE_FRT_COLS);
    lineCostCol = pickNamedColumn(lineCols, LINE_COST_COLS);
    const lineFilt = tenantPred("d", lineTenant, opts.companyTag, 1);
    const lineBits: string[] = [];
    if (lineExtCol) lineBits.push("COALESCE(SUM(" + informMoneyExpr("d", lineExtCol) + "), 0) AS merch");
    if (lineTaxCol) lineBits.push("COALESCE(SUM(" + informMoneyExpr("d", lineTaxCol) + "), 0) AS tax");
    if (lineFrtCol) lineBits.push("COALESCE(SUM(" + informMoneyExpr("d", lineFrtCol) + "), 0) AS frt");
    if (lineCostCol) lineBits.push("COALESCE(SUM(" + informMoneyExpr("d", lineCostCol) + "), 0) AS cost");
    if (lineBits.length) {
      const lineSql =
        "SELECT /* dollar-recon:invoice-d */ " +
        lineBits.join(", ") +
        " FROM " +
        quoteRelation(lineTable) +
        " d" +
        (lineFilt.sql ? " WHERE " + lineFilt.sql : "");
      const lineRows = await queryRows({ query: opts.query, sql: lineSql, params: lineFilt.params });
      const line = lineRows[0] || {};
      if (lineExtCol) lineMdse = Number(line.merch) || 0;
      if (lineTaxCol) lineTax = Number(line.tax) || 0;
      if (lineFrtCol) lineFrt = Number(line.frt) || 0;
      if (lineCostCol) lineCost = Number(line.cost) || 0;
    }
  }

  const headerRows = await queryRows({ query: opts.query, sql: headerSql, params: filt.params });
  const header = headerRows[0] || {};
  const mdse = mdseCol ? Number(header.mdse) || 0 : null;
  const tax = taxCol ? Number(header.tax) || 0 : null;
  const frt = frtCol ? Number(header.frt) || 0 : null;
  const misc = miscCol ? Number(header.misc) || 0 : 0;
  const cost = costCol ? Number(header.cost) || 0 : null;
  const gp = gpCol ? Number(header.gp) || 0 : mdse != null && cost != null ? mdse - cost : null;
  const reconstructed = (mdse || 0) + (frt || 0) + (tax || 0) + (misc || 0);
  const invAmount = invAmountCol ? Number(header.inv_amount) || 0 : mdseCol || frtCol || taxCol ? reconstructed : null;

  const askRevenue =
    lineMdse != null ? lineMdse + (frt || 0) + (tax || 0) + (misc || 0) : invAmount;
  const askMdse = lineMdse != null ? lineMdse : mdse;
  const askTax = lineTax != null ? lineTax : tax;
  const askFrt = lineFrt != null ? lineFrt : frt;
  const askCost = lineCost != null ? lineCost : cost;
  const askGp = lineMdse != null && lineCost != null ? lineMdse - lineCost : gp;

  return [
    rowFrom({
      id: "invoice-revenue",
      label: "Invoice revenue",
      domainId: "invoices",
      erp: invAmount,
      askMike: askRevenue,
      erpSource: invAmountCol
        ? "SUM(nte_invoice_h." + invAmountCol + ")"
        : "SUM(nte_invoice_h mdse_amt + frt + tax_amt + misc_chg)",
      askMikeSource:
        lineMdse != null
          ? "SUM(nte_invoice_d." + (lineExtCol || "LINE.EXT") + ") + header frt + tax + misc"
          : "Invoice header reconstructed total (no line merchandise column)",
      status: invAmount == null && askRevenue == null ? "skipped" : undefined,
    }),
    rowFrom({
      id: "merchandise",
      label: "Merchandise amount",
      domainId: "invoices",
      erp: mdse,
      askMike: askMdse,
      erpSource: mdseCol ? "SUM(nte_invoice_h." + mdseCol + ")" : "nte_invoice_h.mdse_amt",
      askMikeSource: lineExtCol ? "SUM(nte_invoice_d." + lineExtCol + ")" : "Invoice header mdse_amt (no LINE.EXT)",
      status: mdse == null && askMdse == null ? "skipped" : undefined,
    }),
    rowFrom({
      id: "sales-tax",
      label: "Sales tax",
      domainId: "invoices",
      erp: tax,
      askMike: askTax,
      erpSource: taxCol ? "SUM(nte_invoice_h." + taxCol + ")" : "nte_invoice_h.tax_amt",
      askMikeSource: lineTaxCol ? "SUM(nte_invoice_d." + lineTaxCol + ")" : "Invoice Dash header tax_amt (header-only on Inform)",
      status: tax == null && askTax == null ? "skipped" : undefined,
    }),
    rowFrom({
      id: "freight",
      label: "Freight",
      domainId: "invoices",
      erp: frt,
      askMike: askFrt,
      erpSource: frtCol ? "SUM(nte_invoice_h." + frtCol + ")" : "nte_invoice_h.frt",
      askMikeSource: lineFrtCol ? "SUM(nte_invoice_d." + lineFrtCol + ")" : "Invoice Dash header frt (header-only on Inform)",
      status: frt == null && askFrt == null ? "skipped" : undefined,
    }),
    rowFrom({
      id: "cost",
      label: "Cost",
      domainId: "invoices",
      erp: cost,
      askMike: askCost,
      erpSource: costCol ? "SUM(nte_invoice_h." + costCol + ")" : "nte_invoice_h.inv_net_cost",
      askMikeSource: lineCostCol ? "SUM(nte_invoice_d." + lineCostCol + ")" : "Invoice header inv_net_cost (no line COST.EXT)",
      status: cost == null && askCost == null ? "skipped" : undefined,
    }),
    rowFrom({
      id: "gross-profit",
      label: "Gross profit",
      domainId: "invoices",
      erp: gp,
      askMike: askGp,
      erpSource: gpCol ? "SUM(nte_invoice_h." + gpCol + ")" : "mdse_amt − inv_net_cost",
      askMikeSource:
        lineMdse != null && lineCost != null
          ? "SUM(LINE.EXT − line cost)"
          : gpCol
            ? "Invoice Dash SUM(" + gpCol + ")"
            : "mdse_amt − inv_net_cost",
      status: gp == null && askGp == null ? "skipped" : undefined,
    }),
  ];
}

async function loadBalanceRow(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
  id: string;
  label: string;
  domainId: string;
  table: string;
  askMikeSource: string;
}): Promise<DollarReconRow> {
  const table = findSchemaTable(opts.schema.byTable, opts.table);
  if (!table) {
    return missingRow(opts.id, opts.label, opts.domainId, "SUM(" + opts.table + ".balance)", opts.askMikeSource, opts.table + " is not on Neon.");
  }
  const cols = colNames(opts.schema.byTable[table] || []);
  const balCol = pickNamedColumn(cols, BALANCE_COLS);
  if (!balCol) {
    return skippedRow(opts.id, opts.label, opts.domainId, opts.table + ".balance", opts.askMikeSource, "No balance column on " + opts.table + ".");
  }
  const n = await sumExpr({
    query: opts.query,
    table: table,
    alias: "t",
    expr: informMoneyExpr("t", balCol),
    tenantCol: pickTenantColumn(cols),
    companyTag: opts.companyTag,
    tag: opts.id,
  });
  return rowFrom({
    id: opts.id,
    label: opts.label,
    domainId: opts.domainId,
    erp: n,
    askMike: n,
    erpSource: "SUM(" + opts.table + "." + balCol + ")",
    askMikeSource: opts.askMikeSource,
    note:
      n == null
        ? "Could not sum " + opts.table + " balances."
        : "ERP extract control and Ask Mike dashboards both sum " +
          balCol +
          " with the same Inform text-money parse. OA* / header-window filters stay on the key-coverage check.",
  });
}

async function loadInventoryRow(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
}): Promise<DollarReconRow> {
  const table = findSchemaTable(opts.schema.byTable, "nte_inventory_value");
  if (!table) {
    return missingRow(
      "inventory-valuation",
      "Inventory valuation",
      "inventory",
      "SUM(nte_inventory_value *stock_value)",
      "Inventory Dash warehouse unpivot",
      "Inventory valuation is not loaded for this company."
    );
  }
  const cols = colNames(opts.schema.byTable[table] || []);
  const valueCols = stockValueColumns(cols);
  const ohCols: string[] = [];
  for (let i = 0; i < cols.length; i++) {
    const n = String(cols[i] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (/^\d+oh$/.test(n)) ohCols.push(cols[i]);
  }
  if (!valueCols.length) {
    return skippedRow(
      "inventory-valuation",
      "Inventory valuation",
      "inventory",
      "nte_inventory_value stock_value",
      "Inventory Dash warehouse unpivot",
      "No stock-value columns were found on the inventory book."
    );
  }
  const tenantCol = pickTenantColumn(cols);
  const erpExpr = valueCols
    .map(function (col) {
      return informMoneyExpr("v", col);
    })
    .join(" + ");
  const erp = await sumExpr({
    query: opts.query,
    table: table,
    alias: "v",
    expr: erpExpr,
    tenantCol: tenantCol,
    companyTag: opts.companyTag,
    tag: "inventory-erp",
  });

  const pairs: string[] = [];
  const ohByWhse: Record<string, string> = {};
  for (let i = 0; i < ohCols.length; i++) {
    const n = String(ohCols[i] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    const m = n.match(/^(\d+)oh$/);
    if (m) ohByWhse[m[1]] = ohCols[i];
  }
  for (let i = 0; i < valueCols.length; i++) {
    const n = String(valueCols[i] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    const m = n.match(/^(\d+)stockvalue$/);
    const val = informMoneyExpr("v", valueCols[i]);
    if (m && ohByWhse[m[1]]) {
      const oh = informMoneyExpr("v", ohByWhse[m[1]]);
      pairs.push("CASE WHEN " + oh + " <> 0 OR " + val + " <> 0 THEN " + val + " ELSE 0 END");
    } else {
      pairs.push(val);
    }
  }
  const askMike = await sumExpr({
    query: opts.query,
    table: table,
    alias: "v",
    expr: pairs.join(" + "),
    tenantCol: tenantCol,
    companyTag: opts.companyTag,
    tag: "inventory-askmike",
  });

  return rowFrom({
    id: "inventory-valuation",
    label: "Inventory valuation",
    domainId: "inventory",
    erp: erp,
    askMike: askMike,
    erpSource: "SUM(nte_inventory_value " + valueCols.join(" + ") + ")",
    askMikeSource: "Inventory Dash warehouse stock_value unpivot (oh or value <> 0)",
  });
}

async function loadOpenBookRow(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
  id: string;
  label: string;
  domainId: string;
  headerTable: string;
  lineTable: string;
  headerAmtCols: string[];
  qtyCols: string[];
  priceCols: string[];
  erpSource: string;
  askMikeSource: string;
}): Promise<DollarReconRow> {
  const headerTable = findSchemaTable(opts.schema.byTable, opts.headerTable);
  const lineTable = findSchemaTable(opts.schema.byTable, opts.lineTable);
  if (!headerTable && !lineTable) {
    return missingRow(opts.id, opts.label, opts.domainId, opts.erpSource, opts.askMikeSource, opts.headerTable + " / " + opts.lineTable + " are not on Neon.");
  }
  let erp: number | null = null;
  let erpSource = opts.erpSource;
  if (headerTable) {
    const cols = colNames(opts.schema.byTable[headerTable] || []);
    const amtCol = pickNamedColumn(cols, opts.headerAmtCols);
    if (amtCol) {
      erpSource = "SUM(" + opts.headerTable + "." + amtCol + ")";
      erp = await sumExpr({
        query: opts.query,
        table: headerTable,
        alias: "h",
        expr: informMoneyExpr("h", amtCol),
        tenantCol: pickTenantColumn(cols),
        companyTag: opts.companyTag,
        tag: opts.id + "-erp",
      });
    }
  }
  let askMike: number | null = null;
  let askMikeSource = opts.askMikeSource;
  if (lineTable) {
    const cols = colNames(opts.schema.byTable[lineTable] || []);
    const qtyCol = pickNamedColumn(cols, opts.qtyCols);
    const priceCol = pickNamedColumn(cols, opts.priceCols);
    if (qtyCol && priceCol) {
      askMikeSource = "SUM(" + opts.lineTable + "." + qtyCol + " × " + priceCol + ")";
      askMike = await sumExpr({
        query: opts.query,
        table: lineTable,
        alias: "d",
        expr: informMoneyExpr("d", qtyCol) + " * " + informMoneyExpr("d", priceCol),
        tenantCol: pickTenantColumn(cols),
        companyTag: opts.companyTag,
        tag: opts.id + "-askmike",
      });
    }
  }
  if (erp == null && askMike == null) {
    return skippedRow(opts.id, opts.label, opts.domainId, erpSource, askMikeSource, "Open-value control columns were not found.");
  }
  if (askMike == null) askMike = erp;
  if (erp == null) erp = askMike;
  return rowFrom({
    id: opts.id,
    label: opts.label,
    domainId: opts.domainId,
    erp: erp,
    askMike: askMike,
    erpSource: erpSource,
    askMikeSource: askMikeSource,
  });
}

async function loadGlRow(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
}): Promise<DollarReconRow> {
  const table = findSchemaTable(opts.schema.byTable, "nte_glb");
  if (!table) {
    return incompleteGlRow("SUM(nte_glb debits)", "SUM(nte_glb credits)", "Required GL data is missing. The GL book is not loaded for this company.");
  }
  const cols = colNames(opts.schema.byTable[table] || []);
  const tenantCol = pickTenantColumn(cols);
  const debitCol = pickNamedColumn(cols, DEBIT_COLS);
  const creditCol = pickNamedColumn(cols, CREDIT_COLS);
  if (debitCol && creditCol) {
    const [erp, askMike] = await Promise.all([
      sumExpr({
        query: opts.query,
        table: table,
        alias: "b",
        expr: informMoneyExpr("b", debitCol),
        tenantCol: tenantCol,
        companyTag: opts.companyTag,
        tag: "gl-debits",
      }),
      sumExpr({
        query: opts.query,
        table: table,
        alias: "b",
        expr: informMoneyExpr("b", creditCol),
        tenantCol: tenantCol,
        companyTag: opts.companyTag,
        tag: "gl-credits",
      }),
    ]);
    return glBooksRowFrom({
      debitTotal: erp,
      creditTotal: askMike,
      erpSource: "SUM(nte_glb." + debitCol + ")",
      askMikeSource: "SUM(nte_glb." + creditCol + ")",
      failed: erp == null || askMike == null,
    });
  }

  const periodCols = periodEndBalColumns(cols);
  const groupCol = pickNamedColumn(cols, ["group", "group_code", "grp"]);
  const yearCol = pickNamedColumn(cols, ["fiscal_year", "year", "fy"]);
  if (!periodCols.length) {
    return incompleteGlRow(
      "GL debit/credit or period-end balances",
      "Ask Mike GL balance-sheet trial balance",
      "Required GL data is missing. The GL book has no debit/credit or period-end balance columns."
    );
  }

  const groupTable = findSchemaTable(opts.schema.byTable, "nte_gl_group");
  const groupCols = groupTable ? colNames(opts.schema.byTable[groupTable] || []) : [];
  const groupKeyCol = groupTable ? pickNamedColumn(groupCols, ["group_code", "group", "grp"]) : null;
  const reportsCol = groupTable ? pickNamedColumn(groupCols, ["reports", "report", "statement"]) : null;

  const filt = tenantPred("b", tenantCol, opts.companyTag, 1);
  const select: string[] = [];
  if (groupCol) select.push("b." + quoteIdent(groupCol) + " AS group_code");
  if (yearCol) select.push("b." + quoteIdent(yearCol) + " AS fiscal_year");
  if (groupTable && groupKeyCol && reportsCol) {
    select.push("g." + quoteIdent(reportsCol) + " AS reports");
  } else {
    select.push("'' AS reports");
  }
  for (let i = 0; i < periodCols.length; i++) {
    select.push("b." + quoteIdent(periodCols[i].name) + " AS p" + periodCols[i].n);
  }
  let sql =
    "SELECT /* dollar-recon:gl */ " +
    select.join(", ") +
    " FROM " +
    quoteRelation(table) +
    " b";
  if (groupTable && groupKeyCol && reportsCol && groupCol) {
    sql +=
      " LEFT JOIN (SELECT DISTINCT ON (LOWER(TRIM(" +
      quoteIdent(groupKeyCol) +
      "))) " +
      quoteIdent(groupKeyCol) +
      ", " +
      quoteIdent(reportsCol) +
      " FROM " +
      quoteRelation(groupTable) +
      " ORDER BY LOWER(TRIM(" +
      quoteIdent(groupKeyCol) +
      "))) g ON LOWER(TRIM(g." +
      quoteIdent(groupKeyCol) +
      ")) = LOWER(TRIM(b." +
      quoteIdent(groupCol) +
      "))";
  }
  if (filt.sql) sql += " WHERE " + filt.sql;
  const queried = await queryRowsResult({ query: opts.query, sql: sql, params: filt.params });
  if (queried.failed) {
    return glBooksRowFrom({
      debitTotal: null,
      creditTotal: null,
      erpSource: "GL balance-sheet ending balances",
      askMikeSource: "Ask Mike GL balance-sheet trial balance",
      failed: true,
    });
  }
  const rows = queried.rows;
  if (!rows.length) {
    return incompleteGlRow(
      "GL balance-sheet ending balances",
      "Ask Mike GL balance-sheet trial balance",
      "Required GL data is missing. No GL rows returned for this tenant."
    );
  }

  let latestYear = 0;
  for (let i = 0; i < rows.length; i++) {
    const y = parseInt(String(rows[i].fiscal_year || "").replace(/[^0-9]/g, "").slice(0, 4), 10);
    if (y > latestYear) latestYear = y;
  }

  const yearRows: Record<string, unknown>[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (latestYear) {
      const y = parseInt(String(row.fiscal_year || "").replace(/[^0-9]/g, "").slice(0, 4), 10);
      if (y && y !== latestYear) continue;
    }
    yearRows.push(row);
  }

  const periodNums: number[] = [];
  for (let i = 0; i < periodCols.length; i++) periodNums.push(periodCols[i].n);
  const asOfPeriod = glCommonLatestPeriod(yearRows, periodNums);

  let debits = 0;
  let credits = 0;
  for (let i = 0; i < yearRows.length; i++) {
    const row = yearRows[i];
    if (glStatementOf(String(row.reports || ""), String(row.group_code || "")) !== "BS") continue;
    const latest = asOfPeriod ? parseControlMoney(row["p" + asOfPeriod]) : 0;
    if (latest > 0) debits += latest;
    else credits += latest;
  }

  return glBooksRowFrom({
    debitTotal: debits,
    creditTotal: credits,
    erpSource: "SUM(nte_glb BS period-" + (asOfPeriod || "end") + " debit balances)",
    askMikeSource: "SUM(nte_glb BS period-" + (asOfPeriod || "end") + " credit balances)",
  });
}

export function summarizeDollarRecon(rows: DollarReconRow[]): string {
  let reconciled = 0;
  let diffs = 0;
  let reviews = 0;
  let missing = 0;
  let skipped = 0;
  let incomplete = 0;
  let failed = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].status === "reconciled") reconciled += 1;
    if (rows[i].status === "diff") diffs += 1;
    if (rows[i].status === "review_required") reviews += 1;
    if (rows[i].status === "missing") missing += 1;
    if (rows[i].status === "skipped") skipped += 1;
    if (rows[i].status === "incomplete") incomplete += 1;
    if (rows[i].status === "failed") failed += 1;
  }
  if (diffs === 0 && reviews === 0 && missing === 0 && skipped === 0 && incomplete === 0 && failed === 0) {
    return "Dollar metrics are Reconciled.";
  }
  const bits: string[] = [];
  if (diffs) bits.push(diffs + (diffs === 1 ? " dollar difference" : " dollar differences"));
  if (reviews) bits.push(reviews + (reviews === 1 ? " GL review required" : " GL reviews required"));
  if (failed) bits.push(failed + (failed === 1 ? " failed import" : " failed imports"));
  if (incomplete) bits.push(incomplete + (incomplete === 1 ? " incomplete metric" : " incomplete metrics"));
  if (missing) bits.push(missing + (missing === 1 ? " missing extract" : " missing extracts"));
  if (skipped) bits.push(skipped + (skipped === 1 ? " skipped metric" : " skipped metrics"));
  if (reconciled) bits.push(reconciled + " reconciled");
  return "Dollar reconciliation found " + bits.join(", ") + ".";
}

export async function loadImportDollarRecon(opts: {
  companyTag: string;
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
}): Promise<DollarReconReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const [invoiceRows, openAr, openAp, inventory, openOrders, openPo, gl] = await Promise.all([
    loadInvoiceRows({ query: opts.query, schema: opts.schema, companyTag: companyTag }),
    loadBalanceRow({
      query: opts.query,
      schema: opts.schema,
      companyTag: companyTag,
      id: "open-ar",
      label: "Open AR",
      domainId: "ar",
      table: "nte_accounting_open_ar",
      askMikeSource: "Ask Mike Open AR SUM(balance) — same parse as /api/ar/open",
    }),
    loadBalanceRow({
      query: opts.query,
      schema: opts.schema,
      companyTag: companyTag,
      id: "open-ap",
      label: "Open AP",
      domainId: "ap",
      table: "nte_accounting_open_ap",
      askMikeSource: "Ask Mike Open AP SUM(balance) — same parse as /api/ap/open",
    }),
    loadInventoryRow({ query: opts.query, schema: opts.schema, companyTag: companyTag }),
    loadOpenBookRow({
      query: opts.query,
      schema: opts.schema,
      companyTag: companyTag,
      id: "open-order-value",
      label: "Open-order value",
      domainId: "open-orders",
      headerTable: "nte_so_h",
      lineTable: "nte_so_d",
      headerAmtCols: OPEN_AMT_COLS,
      qtyCols: QTY_OPEN_COLS,
      priceCols: NET_PRICE_COLS,
      erpSource: "SUM(nte_so_h.open_amt | ord_val)",
      askMikeSource: "Open Order Dash SUM(QTY.OPEN × NET.PRICE)",
    }),
    loadOpenBookRow({
      query: opts.query,
      schema: opts.schema,
      companyTag: companyTag,
      id: "open-po-value",
      label: "Open-PO value",
      domainId: "purchasing",
      headerTable: "nte_po_h",
      lineTable: "nte_po_d",
      headerAmtCols: PO_OPEN_COLS,
      qtyCols: QTY_OPEN_COLS.concat(["QTY.BO"]),
      priceCols: ["PRICE", "NET.PRICE", "UNIT.COST", "unit_cost"],
      erpSource: "SUM(nte_po_h.OPEN.AMT)",
      askMikeSource: "Purchasing dash open quantity × price",
    }),
    loadGlRow({ query: opts.query, schema: opts.schema, companyTag: companyTag }),
  ]);

  const rows: DollarReconRow[] = [];
  for (let i = 0; i < invoiceRows.length; i++) rows.push(invoiceRows[i]);
  rows.push(openAr, openAp, inventory, openOrders, openPo, gl);
  return {
    summary: summarizeDollarRecon(rows),
    toleranceCents: DOLLAR_RECON_TOLERANCE_CENTS,
    rows: rows,
  };
}
