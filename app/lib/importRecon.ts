/**
 * Read-only Inform landing reconciliation.
 * Compares expected extract tables / key coverage to what landed on Neon.
 * Never ALTER / ADD COLUMN on nte_*. Sample identity fields are Demo-overlaid at the API.
 */

import {
  pickNamedColumn,
  pickTenantColumn,
  quoteIdent,
  quoteRelation,
  type SchemaColumn,
} from "./dataFreshness";
import {
  CRM_INFORM_DOMAIN,
  countTableRows,
  execHealthQuery,
  findSchemaTable,
  type ImportHealthQueryFn,
  type PublicSchema,
} from "./importHealth";
import {
  NO_RECEIPT_DATA_DETAIL,
  NO_RECEIPT_DATA_LOADED,
  PO_HEADER_TABLE,
  PO_LINE_TABLE,
  RECEIPT_FEED_CHECK_ID,
  RECEIPT_FEED_CHECK_LABEL,
  RECEIPT_FEED_TABLE,
} from "./receiptFeed";

export type ReconCheckStatus = "ok" | "watch" | "gap" | "missing" | "skipped";

export type ReconSample = {
  key: string;
  customer?: string;
  salesman?: string;
};

export type ReconCheck = {
  id: string;
  label: string;
  domainId: string;
  status: ReconCheckStatus;
  expected: string;
  landed: string;
  gapCount: number | null;
  gapLabel: string;
  note: string;
  samples: ReconSample[];
};

export type ReconReport = {
  checks: ReconCheck[];
  partialDomainIds: string[];
  summary: string;
};

export type ReconPairDef = {
  id: string;
  label: string;
  domainId: string;
  left: { table: string; keys: string[] };
  right: { table: string; keys: string[] };
  nameCols?: string[];
  salesmanCols?: string[];
  optionalRight?: boolean;
  optionalLeft?: boolean;
  /** Left keys starting with these prefixes are AR-only documents, not sales invoices. */
  ignoreLeftKeyPrefixes?: string[];
  /** Optional note column used to ignore AR-only deposit invoices (no OE header). */
  ignoreLeftNoteCols?: string[];
  ignoreLeftNotePrefixes?: string[];
  leftDateCols?: string[];
  rightDateCols?: string[];
  /** Only compare left rows on/after the first dense month on the right extract. */
  alignToRightDateCoverage?: boolean;
};

/** Months on the right extract with at least this many dated rows count as coverage. */
export const RECON_DENSE_MONTH_MIN_ROWS = 100;

export const RECON_PAIRS: ReconPairDef[] = [
  {
    id: "invoice-header-lines",
    label: "Invoice headers vs lines",
    domainId: "invoices",
    left: { table: "nte_invoice_h", keys: ["invoice_num", "INVOICE#", "invoice#"] },
    right: { table: "nte_invoice_d", keys: ["INVOICE#", "invoice_num", "invoice#"] },
    nameCols: ["cust_nm", "cname", "name", "customer"],
    salesmanCols: ["slsman", "slmn_name_full", "salesman"],
  },
  {
    id: "so-header-lines",
    label: "Open order headers vs lines",
    domainId: "open-orders",
    left: { table: "nte_so_h", keys: ["order_num", "ORDER#", "ord_num"] },
    right: { table: "nte_so_d", keys: ["ORDER#", "order_num", "ord_num"] },
    nameCols: ["cname", "name", "cust_nm", "customer"],
    salesmanCols: ["slsman", "salesman"],
  },
  {
    id: "quote-header-lines",
    label: "Quote headers vs lines",
    domainId: "quotes",
    left: { table: "nte_quotes_h", keys: ["order_num", "quote_num", "QUOTE#"] },
    right: { table: "nte_quotes_d", keys: ["order_num", "quote_num", "QUOTE#"] },
    nameCols: ["cname", "name", "cust_nm", "customer"],
    salesmanCols: ["slsman", "salesman"],
  },
  {
    id: "po-header-lines",
    label: "PO headers vs lines",
    domainId: "purchasing",
    left: { table: "nte_po_h", keys: ["PO#", "po_num", "po#", "ord_num", "order_num"] },
    right: { table: "nte_po_d", keys: ["PO#", "po_num", "po#", "ord_num"] },
    nameCols: ["vname", "vendor_name", "vendor", "name"],
  },
  {
    id: "ar-invoice-headers",
    label: "Open AR invoices on invoice headers",
    domainId: "ar",
    left: { table: "nte_accounting_open_ar", keys: ["invoice_num", "INVOICE#"] },
    right: { table: "nte_invoice_h", keys: ["invoice_num", "INVOICE#"] },
    nameCols: ["shipto", "cust_nm", "name", "customer"],
    ignoreLeftKeyPrefixes: ["OA"],
    ignoreLeftNoteCols: ["dispute_note_sv", "dispute_note"],
    ignoreLeftNotePrefixes: ["Deposit Invoice"],
    leftDateCols: ["invoice_date"],
    rightDateCols: ["inv_date", "invoice_date"],
    alignToRightDateCoverage: true,
  },
];

export const CRM_RECON_PAIRS: ReconPairDef[] = [
  {
    id: "crm-contacts-customers",
    label: "CRM contacts on customer master",
    domainId: CRM_INFORM_DOMAIN.id,
    left: { table: "nte_contacts", keys: ["nte_customer_id", "customer_id", "cust_num"] },
    right: { table: "nte_customer", keys: ["id", "nte_customer_id", "cust_num"] },
    nameCols: ["name", "first_name", "last_name"],
    optionalLeft: true,
    optionalRight: true,
  },
];

export const EXPECTED_TABLES_CHECK_ID = "expected-tables";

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

function keyExpr(alias: string, column: string) {
  return "NULLIF(TRIM(" + alias + "." + quoteIdent(column) + "::text), '')";
}

export function sanitizeReconPrefix(prefix: string) {
  return String(prefix || "").replace(/[^A-Za-z0-9]/g, "");
}

export function ignoreLeftPrefixSql(alias: string, keyCol: string, prefixes: string[] | undefined) {
  const bits: string[] = [];
  const list = Array.isArray(prefixes) ? prefixes : [];
  for (let i = 0; i < list.length; i++) {
    const safe = sanitizeReconPrefix(list[i]);
    if (!safe) continue;
    bits.push(keyExpr(alias, keyCol) + " NOT ILIKE '" + safe + "%'");
  }
  return bits.join(" AND ");
}

export function sanitizeReconNotePrefix(prefix: string) {
  return String(prefix || "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function ignoreLeftNotePrefixSql(alias: string, noteCol: string, prefixes: string[] | undefined) {
  const bits: string[] = [];
  const list = Array.isArray(prefixes) ? prefixes : [];
  for (let i = 0; i < list.length; i++) {
    const safe = sanitizeReconNotePrefix(list[i]);
    if (!safe) continue;
    const note = keyExpr(alias, noteCol);
    bits.push("(" + note + " IS NULL OR " + note + " NOT ILIKE '" + safe + "%')");
  }
  return bits.join(" AND ");
}

export function informDateExpr(alias: string, column: string) {
  const col = alias + "." + quoteIdent(column) + "::text";
  return (
    "CASE WHEN NULLIF(TRIM(" +
    col +
    "), '') IS NULL THEN NULL WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}' THEN TRIM(" +
    col +
    ")::timestamp::date WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}'), 'MM/DD/YYYY') WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}([^0-9]|$)' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'), 'MM/DD/YY') WHEN TRIM(" +
    col +
    ") ~ '^[0-9]{8}' THEN to_date(substring(TRIM(" +
    col +
    ") from '^[0-9]{8}'), 'YYYYMMDD') ELSE NULL END"
  );
}

export function denseRightMonthFloorSql(opts: {
  rightTable: string;
  rightKey: string;
  rightDateCol: string;
  rightTenant: string | null;
  companyTag: string;
  paramIndex: number;
}) {
  const rightDate = informDateExpr("cov", opts.rightDateCol);
  const filt = tenantPred("cov", opts.rightTenant, opts.companyTag, opts.paramIndex);
  const where: string[] = [keyExpr("cov", opts.rightKey) + " IS NOT NULL", rightDate + " IS NOT NULL"];
  if (filt.sql) where.push(filt.sql);
  return {
    sql:
      "(SELECT MIN(month_start) FROM (SELECT date_trunc('month', " +
      rightDate +
      ")::date AS month_start FROM " +
      quoteRelation(opts.rightTable) +
      " cov WHERE " +
      where.join(" AND ") +
      " GROUP BY 1 HAVING COUNT(*) >= " +
      RECON_DENSE_MONTH_MIN_ROWS +
      ") coverage)",
    params: filt.params,
  };
}

function extraLeftCoverage(opts: {
  alias: string;
  keyCol: string;
  prefixes?: string[];
  noteCol?: string | null;
  notePrefixes?: string[];
  leftDateCol?: string | null;
  rightTable?: string;
  rightKey?: string;
  rightDateCol?: string | null;
  rightTenant?: string | null;
  companyTag: string;
  paramIndex: number;
  alignToRightDateCoverage?: boolean;
}) {
  const preds: string[] = [];
  const params: string[] = [];
  let joinSql = "";
  const ignore = ignoreLeftPrefixSql(opts.alias, opts.keyCol, opts.prefixes);
  if (ignore) preds.push(ignore);
  if (opts.noteCol) {
    const ignoreNotes = ignoreLeftNotePrefixSql(opts.alias, opts.noteCol, opts.notePrefixes);
    if (ignoreNotes) preds.push(ignoreNotes);
  }
  if (
    opts.alignToRightDateCoverage &&
    opts.leftDateCol &&
    opts.rightTable &&
    opts.rightKey &&
    opts.rightDateCol
  ) {
    const floor = denseRightMonthFloorSql({
      rightTable: opts.rightTable,
      rightKey: opts.rightKey,
      rightDateCol: opts.rightDateCol,
      rightTenant: opts.rightTenant || null,
      companyTag: opts.companyTag,
      paramIndex: opts.paramIndex,
    });
    const leftDate = informDateExpr(opts.alias, opts.leftDateCol);
    joinSql = " LEFT JOIN LATERAL (SELECT " + floor.sql + " AS floor_date) recon_floor ON TRUE";
    preds.push(
      "(recon_floor.floor_date IS NULL OR (" +
        leftDate +
        " IS NOT NULL AND " +
        leftDate +
        " >= recon_floor.floor_date))"
    );
    for (let i = 0; i < floor.params.length; i++) params.push(floor.params[i]);
  }
  return { joinSql: joinSql, preds: preds, params: params };
}

export function isObviousGap(orphans: number, leftCount: number): boolean {
  if (orphans <= 0) return false;
  if (orphans >= 10) return true;
  if (leftCount > 0 && orphans / leftCount >= 0.01) return true;
  return leftCount > 0 && leftCount <= 25;
}

export function classifyReconGap(orphans: number, leftCount: number): ReconCheckStatus {
  if (orphans <= 0) return "ok";
  return isObviousGap(orphans, leftCount) ? "gap" : "watch";
}

function expectedTablesCheck(schema: PublicSchema, defs: { table: string; required?: boolean }[]): ReconCheck {
  const missing: string[] = [];
  const present: string[] = [];
  for (let i = 0; i < defs.length; i++) {
    const table = findSchemaTable(schema.byTable, defs[i].table);
    if (table) present.push(defs[i].table);
    else if (defs[i].required !== false) missing.push(defs[i].table);
  }
  const status: ReconCheckStatus = missing.length ? (present.length ? "gap" : "missing") : "ok";
  return {
    id: EXPECTED_TABLES_CHECK_ID,
    label: "Expected Inform tables present",
    domainId: "invoices",
    status: status,
    expected: String(defs.length) + " extract tables",
    landed: String(present.length) + " found",
    gapCount: missing.length,
    gapLabel: missing.length ? missing.join(", ") + " missing" : "All expected tables found",
    note:
      missing.length === 0
        ? "Warehouse tables coaches expect for Ask Mike BI are on Neon."
        : "Missing extract tables cannot be invented. Ask the person who owns the Inform job.",
    samples: [],
  };
}

async function countDistinctKeys(opts: {
  query?: ImportHealthQueryFn;
  table: string;
  keyCol: string;
  tenantCol: string | null;
  companyTag: string;
  extraJoinSql?: string;
  extraPreds?: string[];
  extraParams?: string[];
}): Promise<number | null> {
  const filt = tenantPred("t", opts.tenantCol, opts.companyTag, 1);
  const extraPreds = opts.extraPreds || [];
  const extraParams = opts.extraParams || [];
  const whereParts: string[] = [keyExpr("t", opts.keyCol) + " IS NOT NULL"];
  if (filt.sql) whereParts.push(filt.sql);
  for (let i = 0; i < extraPreds.length; i++) whereParts.push(extraPreds[i]);
  const sql =
    "SELECT COUNT(DISTINCT " +
    keyExpr("t", opts.keyCol) +
    ")::bigint AS n FROM " +
    quoteRelation(opts.table) +
    " t" +
    (opts.extraJoinSql || "") +
    " WHERE " +
    whereParts.join(" AND ");
  const params = filt.params.concat(extraParams);
  try {
    const rows = await execHealthQuery(opts.query, sql, params);
    const n = rows[0] && rows[0].n != null ? Number(rows[0].n) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return null;
  }
}

async function countOrphans(opts: {
  query?: ImportHealthQueryFn;
  leftTable: string;
  leftKey: string;
  leftTenant: string | null;
  rightTable: string;
  rightKey: string;
  rightTenant: string | null;
  companyTag: string;
  extraJoinSql?: string;
  extraPreds?: string[];
  extraParams?: string[];
}): Promise<number | null> {
  const leftFilt = tenantPred("h", opts.leftTenant, opts.companyTag, 1);
  const extraPreds = opts.extraPreds || [];
  const extraParams = opts.extraParams || [];
  const rightFilt = tenantPred(
    "d",
    opts.rightTenant,
    opts.companyTag,
    leftFilt.params.length + extraParams.length ? leftFilt.params.length + extraParams.length + 1 : 1
  );
  const params = leftFilt.params.concat(extraParams, rightFilt.params);
  const leftWhere: string[] = [keyExpr("h", opts.leftKey) + " IS NOT NULL"];
  if (leftFilt.sql) leftWhere.push(leftFilt.sql);
  for (let i = 0; i < extraPreds.length; i++) leftWhere.push(extraPreds[i]);
  const rightWhere: string[] = [keyExpr("d", opts.rightKey) + " = " + keyExpr("h", opts.leftKey)];
  if (rightFilt.sql) rightWhere.push(rightFilt.sql);
  const sql =
    "SELECT COUNT(*)::bigint AS n FROM " +
    quoteRelation(opts.leftTable) +
    " h" +
    (opts.extraJoinSql || "") +
    " WHERE " +
    leftWhere.join(" AND ") +
    " AND NOT EXISTS (SELECT 1 FROM " +
    quoteRelation(opts.rightTable) +
    " d WHERE " +
    rightWhere.join(" AND ") +
    ")";
  try {
    const rows = await execHealthQuery(opts.query, sql, params);
    const n = rows[0] && rows[0].n != null ? Number(rows[0].n) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return null;
  }
}

async function sampleOrphans(opts: {
  query?: ImportHealthQueryFn;
  leftTable: string;
  leftKey: string;
  leftTenant: string | null;
  rightTable: string;
  rightKey: string;
  rightTenant: string | null;
  companyTag: string;
  nameCol: string | null;
  salesmanCol: string | null;
  extraJoinSql?: string;
  extraPreds?: string[];
  extraParams?: string[];
}): Promise<ReconSample[]> {
  const leftFilt = tenantPred("h", opts.leftTenant, opts.companyTag, 1);
  const extraPreds = opts.extraPreds || [];
  const extraParams = opts.extraParams || [];
  const rightFilt = tenantPred(
    "d",
    opts.rightTenant,
    opts.companyTag,
    leftFilt.params.length + extraParams.length ? leftFilt.params.length + extraParams.length + 1 : 1
  );
  const params = leftFilt.params.concat(extraParams, rightFilt.params);
  const leftWhere: string[] = [keyExpr("h", opts.leftKey) + " IS NOT NULL"];
  if (leftFilt.sql) leftWhere.push(leftFilt.sql);
  for (let i = 0; i < extraPreds.length; i++) leftWhere.push(extraPreds[i]);
  const rightWhere: string[] = [keyExpr("d", opts.rightKey) + " = " + keyExpr("h", opts.leftKey)];
  if (rightFilt.sql) rightWhere.push(rightFilt.sql);
  const extras: string[] = [];
  if (opts.nameCol) extras.push(keyExpr("h", opts.nameCol) + " AS customer");
  if (opts.salesmanCol) extras.push(keyExpr("h", opts.salesmanCol) + " AS salesman");
  const sql =
    "SELECT " +
    keyExpr("h", opts.leftKey) +
    " AS key" +
    (extras.length ? ", " + extras.join(", ") : "") +
    " FROM " +
    quoteRelation(opts.leftTable) +
    " h" +
    (opts.extraJoinSql || "") +
    " WHERE " +
    leftWhere.join(" AND ") +
    " AND NOT EXISTS (SELECT 1 FROM " +
    quoteRelation(opts.rightTable) +
    " d WHERE " +
    rightWhere.join(" AND ") +
    ") LIMIT 5";
  try {
    const rows = await execHealthQuery(opts.query, sql, params);
    const out: ReconSample[] = [];
    for (let i = 0; i < rows.length; i++) {
      const key = String(rows[i].key == null ? "" : rows[i].key).trim();
      if (!key) continue;
      const sample: ReconSample = { key: key };
      if (rows[i].customer != null && String(rows[i].customer).trim()) {
        sample.customer = String(rows[i].customer).trim();
      }
      if (rows[i].salesman != null && String(rows[i].salesman).trim()) {
        sample.salesman = String(rows[i].salesman).trim();
      }
      out.push(sample);
    }
    return out;
  } catch {
    return [];
  }
}

async function runPair(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  pair: ReconPairDef;
  companyTag: string;
}): Promise<ReconCheck> {
  const pair = opts.pair;
  const leftTable = findSchemaTable(opts.schema.byTable, pair.left.table);
  const rightTable = findSchemaTable(opts.schema.byTable, pair.right.table);
  if (!leftTable) {
    return {
      id: pair.id,
      label: pair.label,
      domainId: pair.domainId,
      status: pair.optionalLeft ? "skipped" : "missing",
      expected: pair.left.table + " keys",
      landed: "table not on Neon",
      gapCount: null,
      gapLabel: pair.left.table + " missing",
      note: pair.optionalLeft
        ? "Optional extract is not on this tenant."
        : "Left-side extract table is not on Neon for this tenant.",
      samples: [],
    };
  }
  if (!rightTable) {
    return {
      id: pair.id,
      label: pair.label,
      domainId: pair.domainId,
      status: pair.optionalRight ? "skipped" : "missing",
      expected: pair.right.table + " coverage",
      landed: "table not on Neon",
      gapCount: null,
      gapLabel: pair.right.table + " missing",
      note: pair.optionalRight
        ? "Customer master is not on this BI warehouse — skipped."
        : "Right-side extract table is not on Neon for this tenant.",
      samples: [],
    };
  }
  const leftCols = colNames(opts.schema.byTable[leftTable] || []);
  const rightCols = colNames(opts.schema.byTable[rightTable] || []);
  const leftKey = pickNamedColumn(leftCols, pair.left.keys);
  const rightKey = pickNamedColumn(rightCols, pair.right.keys);
  if (!leftKey || !rightKey) {
    return {
      id: pair.id,
      label: pair.label,
      domainId: pair.domainId,
      status: "skipped",
      expected: "join key",
      landed: "no matching key column",
      gapCount: null,
      gapLabel: "Skipped — key columns were not found",
      note: "Read-only probe did not invent a join column.",
      samples: [],
    };
  }
  const leftTenant = pickTenantColumn(leftCols);
  const rightTenant = pickTenantColumn(rightCols);
  const nameCol = pair.nameCols ? pickNamedColumn(leftCols, pair.nameCols) : null;
  const salesmanCol = pair.salesmanCols ? pickNamedColumn(leftCols, pair.salesmanCols) : null;
  const leftDateCol = pair.leftDateCols ? pickNamedColumn(leftCols, pair.leftDateCols) : null;
  const rightDateCol = pair.rightDateCols ? pickNamedColumn(rightCols, pair.rightDateCols) : null;
  const leftNoteCol = pair.ignoreLeftNoteCols ? pickNamedColumn(leftCols, pair.ignoreLeftNoteCols) : null;
  const leftCoverage = extraLeftCoverage({
    alias: "h",
    keyCol: leftKey,
    prefixes: pair.ignoreLeftKeyPrefixes,
    noteCol: leftNoteCol,
    notePrefixes: pair.ignoreLeftNotePrefixes,
    leftDateCol: leftDateCol,
    rightTable: rightTable,
    rightKey: rightKey,
    rightDateCol: rightDateCol,
    rightTenant: rightTenant,
    companyTag: opts.companyTag,
    paramIndex: leftTenant && opts.companyTag ? 2 : 1,
    alignToRightDateCoverage: pair.alignToRightDateCoverage,
  });
  const leftCountCoverage = extraLeftCoverage({
    alias: "t",
    keyCol: leftKey,
    prefixes: pair.ignoreLeftKeyPrefixes,
    noteCol: leftNoteCol,
    notePrefixes: pair.ignoreLeftNotePrefixes,
    leftDateCol: leftDateCol,
    rightTable: rightTable,
    rightKey: rightKey,
    rightDateCol: rightDateCol,
    rightTenant: rightTenant,
    companyTag: opts.companyTag,
    paramIndex: leftTenant && opts.companyTag ? 2 : 1,
    alignToRightDateCoverage: pair.alignToRightDateCoverage,
  });
  const [leftCount, rightCount, orphans, samples] = await Promise.all([
    countDistinctKeys({
      query: opts.query,
      table: leftTable,
      keyCol: leftKey,
      tenantCol: leftTenant,
      companyTag: opts.companyTag,
      extraJoinSql: leftCountCoverage.joinSql,
      extraPreds: leftCountCoverage.preds,
      extraParams: leftCountCoverage.params,
    }),
    countDistinctKeys({
      query: opts.query,
      table: rightTable,
      keyCol: rightKey,
      tenantCol: rightTenant,
      companyTag: opts.companyTag,
    }),
    countOrphans({
      query: opts.query,
      leftTable: leftTable,
      leftKey: leftKey,
      leftTenant: leftTenant,
      rightTable: rightTable,
      rightKey: rightKey,
      rightTenant: rightTenant,
      companyTag: opts.companyTag,
      extraJoinSql: leftCoverage.joinSql,
      extraPreds: leftCoverage.preds,
      extraParams: leftCoverage.params,
    }),
    sampleOrphans({
      query: opts.query,
      leftTable: leftTable,
      leftKey: leftKey,
      leftTenant: leftTenant,
      rightTable: rightTable,
      rightKey: rightKey,
      rightTenant: rightTenant,
      companyTag: opts.companyTag,
      nameCol: nameCol,
      salesmanCol: salesmanCol,
      extraJoinSql: leftCoverage.joinSql,
      extraPreds: leftCoverage.preds,
      extraParams: leftCoverage.params,
    }),
  ]);
  const gapCount = orphans;
  const status = gapCount == null ? "watch" : classifyReconGap(gapCount, leftCount || 0);
  const expected = (leftCount == null ? "—" : leftCount.toLocaleString("en-US")) + " distinct " + leftKey;
  const landed = (rightCount == null ? "—" : rightCount.toLocaleString("en-US")) + " distinct " + rightKey;
  const scoped =
    !!(pair.ignoreLeftKeyPrefixes && pair.ignoreLeftKeyPrefixes.length) ||
    !!(leftNoteCol && pair.ignoreLeftNotePrefixes && pair.ignoreLeftNotePrefixes.length) ||
    !!(pair.alignToRightDateCoverage && leftDateCol && rightDateCol);
  const scopedNote =
    "On-account (OA*) documents, deposit-invoice AR credits, and invoices older than the invoice-header extract window are excluded.";
  const gapLabel =
    gapCount == null
      ? "Could not count orphans"
      : gapCount === 0
        ? scoped
          ? "No missing in-scope keys"
          : "No missing keys"
        : gapCount.toLocaleString("en-US") +
          (scoped ? " in-scope left keys not on the right table" : " left keys not on the right table");
  let note =
    status === "ok"
      ? scoped
        ? "In-scope key coverage matches. " + scopedNote
        : "Key coverage matches."
      : status === "watch"
        ? "Small mismatch — watch the next extract."
        : "Obvious gap between source expectation and landed keys.";
  if (scoped && status !== "ok") {
    note =
      (status === "watch" ? "Small in-scope mismatch — watch the next extract. " : "Obvious in-scope gap. ") +
      scopedNote;
  }
  return {
    id: pair.id,
    label: pair.label,
    domainId: pair.domainId,
    status: status,
    expected: expected,
    landed: landed,
    gapCount: gapCount,
    gapLabel: gapLabel,
    note: note,
    samples: samples,
  };
}

export function reconPartialDomainIds(checks: ReconCheck[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < checks.length; i++) {
    if (checks[i].status !== "gap" && checks[i].status !== "missing") continue;
    if (checks[i].id === EXPECTED_TABLES_CHECK_ID) continue;
    if (seen[checks[i].domainId]) continue;
    seen[checks[i].domainId] = true;
    out.push(checks[i].domainId);
  }
  return out;
}

export function summarizeRecon(checks: ReconCheck[]): string {
  let gaps = 0;
  let watches = 0;
  let missing = 0;
  for (let i = 0; i < checks.length; i++) {
    if (checks[i].status === "gap") gaps += 1;
    if (checks[i].status === "watch") watches += 1;
    if (checks[i].status === "missing") missing += 1;
  }
  if (gaps === 0 && watches === 0 && missing === 0) {
    return "Landed tables match the expected Inform coverage checks.";
  }
  const bits: string[] = [];
  if (missing) bits.push(missing + (missing === 1 ? " missing table" : " missing tables"));
  if (gaps) bits.push(gaps + (gaps === 1 ? " obvious gap" : " obvious gaps"));
  if (watches) bits.push(watches + (watches === 1 ? " small watch item" : " small watch items"));
  return "Reconciliation found " + bits.join(", ") + ".";
}

export async function receiptFeedCheck(opts: {
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  companyTag: string;
}): Promise<ReconCheck> {
  const receiptTable = findSchemaTable(opts.schema.byTable, RECEIPT_FEED_TABLE);
  const headerTable = findSchemaTable(opts.schema.byTable, PO_HEADER_TABLE);
  const lineTable = findSchemaTable(opts.schema.byTable, PO_LINE_TABLE);
  function base(status: ReconCheckStatus, extra: Omit<ReconCheck, "id" | "label" | "domainId" | "samples" | "status">): ReconCheck {
    return {
      id: RECEIPT_FEED_CHECK_ID,
      label: RECEIPT_FEED_CHECK_LABEL,
      domainId: "purchasing",
      status: status,
      expected: extra.expected,
      landed: extra.landed,
      gapCount: extra.gapCount,
      gapLabel: extra.gapLabel,
      note: extra.note,
      samples: [],
    };
  }
  if (!headerTable && !lineTable) {
    return base("skipped", {
      expected: "Receipt rows when the PO book is loaded",
      landed: "PO extract not on Neon",
      gapCount: null,
      gapLabel: "Skipped — purchase-order extract was not found",
      note: "Receipt-feed coverage is checked when purchase-order headers or lines are present.",
    });
  }
  async function counted(table: string | null) {
    if (!table) return { present: false, rows: null as number | null };
    const cols = colNames(opts.schema.byTable[table] || []);
    const tenantCol = pickTenantColumn(cols);
    const result = await countTableRows({
      query: opts.query,
      table: table,
      tenantCol: tenantCol,
      companyTag: opts.companyTag,
    });
    return { present: true, rows: result.rows };
  }
  const [headers, lines, receipts] = await Promise.all([
    counted(headerTable),
    counted(lineTable),
    counted(receiptTable),
  ]);
  const poBook = (headers.rows || 0) + (lines.rows || 0);
  if (!receiptTable) {
    return base(poBook > 0 ? "missing" : "skipped", {
      expected: "Receipt rows when the PO book is loaded",
      landed: "Receipt extract not on Neon",
      gapCount: poBook > 0 ? poBook : null,
      gapLabel: "Receipt extract missing",
      note:
        poBook > 0
          ? NO_RECEIPT_DATA_LOADED + ". " + NO_RECEIPT_DATA_DETAIL
          : "Receipt extract is not on this warehouse.",
    });
  }
  const receiptRows = receipts.rows;
  const landed =
    receiptRows == null ? "Could not count receipt rows" : receiptRows.toLocaleString("en-US") + " receipt rows";
  if (receiptRows == null) {
    return base("watch", {
      expected: "Receipt rows when the PO book is loaded",
      landed: landed,
      gapCount: null,
      gapLabel: "Could not count receipt rows",
      note: "Read-only probe could not count the receipt feed.",
    });
  }
  if (poBook > 0 && receiptRows === 0) {
    return base("gap", {
      expected: "Receipt rows when the PO book is loaded",
      landed: landed,
      gapCount: poBook,
      gapLabel: NO_RECEIPT_DATA_LOADED,
      note: NO_RECEIPT_DATA_LOADED + ". " + NO_RECEIPT_DATA_DETAIL,
    });
  }
  return base("ok", {
    expected: "Receipt rows when the PO book is loaded",
    landed: landed,
    gapCount: 0,
    gapLabel: receiptRows > 0 ? "Receipt feed has rows" : "PO book and receipt feed are both empty",
    note: receiptRows > 0 ? "Receipt feed has landed rows." : "No purchase-order book to compare against.",
  });
}

export async function loadImportRecon(opts: {
  companyTag: string;
  query?: ImportHealthQueryFn;
  schema: PublicSchema;
  crmQuery?: ImportHealthQueryFn | null;
  crmSchema?: PublicSchema | null;
}): Promise<ReconReport> {
  const companyTag = String(opts.companyTag || "").trim();
  const expectedDefs: { table: string; required?: boolean }[] = [
    { table: "nte_invoice_h" },
    { table: "nte_invoice_d" },
    { table: "nte_accounting_open_ar" },
    { table: "nte_accounting_open_ap" },
    { table: "nte_inventory_value" },
    { table: "nte_inventory_status" },
    { table: "nte_so_h" },
    { table: "nte_so_d" },
    { table: "nte_po_h" },
    { table: "nte_po_d" },
    { table: "nte_quotes_h" },
    { table: "nte_quotes_d" },
    { table: "nte_glb" },
  ];
  const checks: ReconCheck[] = [expectedTablesCheck(opts.schema, expectedDefs)];
  const pairJobs = RECON_PAIRS.map(function (pair) {
    return runPair({
      query: opts.query,
      schema: opts.schema,
      pair: pair,
      companyTag: companyTag,
    });
  });
  const pairRows = await Promise.all(pairJobs);
  for (let i = 0; i < pairRows.length; i++) checks.push(pairRows[i]);
  checks.push(
    await receiptFeedCheck({
      query: opts.query,
      schema: opts.schema,
      companyTag: companyTag,
    })
  );

  if (opts.crmQuery && opts.crmSchema) {
    const crmJobs = CRM_RECON_PAIRS.map(function (pair) {
      return runPair({
        query: opts.crmQuery || undefined,
        schema: opts.crmSchema as PublicSchema,
        pair: pair,
        companyTag: companyTag,
      });
    });
    const crmRows = await Promise.all(crmJobs);
    for (let i = 0; i < crmRows.length; i++) checks.push(crmRows[i]);
  }

  return {
    checks: checks,
    partialDomainIds: reconPartialDomainIds(checks),
    summary: summarizeRecon(checks),
  };
}
