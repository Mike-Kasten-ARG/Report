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
  execHealthQuery,
  findSchemaTable,
  type ImportHealthQueryFn,
  type PublicSchema,
} from "./importHealth";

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
};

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
    id: "invoice-customer-master",
    label: "Invoice customers on customer master",
    domainId: "customers",
    left: { table: "nte_invoice_h", keys: ["cust_num"] },
    right: { table: "nte_customer", keys: ["cust_num", "inform_customer_id", "account_number"] },
    nameCols: ["cust_nm", "cname", "name"],
    salesmanCols: ["slsman"],
    optionalRight: true,
  },
  {
    id: "ar-invoice-headers",
    label: "Open AR invoices on invoice headers",
    domainId: "ar",
    left: { table: "nte_accounting_open_ar", keys: ["invoice_num", "INVOICE#"] },
    right: { table: "nte_invoice_h", keys: ["invoice_num", "INVOICE#"] },
    nameCols: ["shipto", "cust_nm", "name", "customer"],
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
}): Promise<number | null> {
  const filt = tenantPred("t", opts.tenantCol, opts.companyTag, 1);
  const where = filt.sql ? " WHERE " + filt.sql + " AND " + keyExpr("t", opts.keyCol) + " IS NOT NULL" : " WHERE " + keyExpr("t", opts.keyCol) + " IS NOT NULL";
  const sql =
    "SELECT COUNT(DISTINCT " +
    keyExpr("t", opts.keyCol) +
    ")::bigint AS n FROM " +
    quoteRelation(opts.table) +
    " t" +
    where;
  try {
    const rows = await execHealthQuery(opts.query, sql, filt.params);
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
}): Promise<number | null> {
  const leftFilt = tenantPred("h", opts.leftTenant, opts.companyTag, 1);
  const rightFilt = tenantPred("d", opts.rightTenant, opts.companyTag, leftFilt.params.length ? 2 : 1);
  const params = leftFilt.params.concat(rightFilt.params);
  const leftWhere: string[] = [keyExpr("h", opts.leftKey) + " IS NOT NULL"];
  if (leftFilt.sql) leftWhere.push(leftFilt.sql);
  const rightWhere: string[] = [keyExpr("d", opts.rightKey) + " = " + keyExpr("h", opts.leftKey)];
  if (rightFilt.sql) rightWhere.push(rightFilt.sql);
  const sql =
    "SELECT COUNT(*)::bigint AS n FROM " +
    quoteRelation(opts.leftTable) +
    " h WHERE " +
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
}): Promise<ReconSample[]> {
  const leftFilt = tenantPred("h", opts.leftTenant, opts.companyTag, 1);
  const rightFilt = tenantPred("d", opts.rightTenant, opts.companyTag, leftFilt.params.length ? 2 : 1);
  const params = leftFilt.params.concat(rightFilt.params);
  const leftWhere: string[] = [keyExpr("h", opts.leftKey) + " IS NOT NULL"];
  if (leftFilt.sql) leftWhere.push(leftFilt.sql);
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
    " h WHERE " +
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
  const [leftCount, rightCount, orphans, samples] = await Promise.all([
    countDistinctKeys({
      query: opts.query,
      table: leftTable,
      keyCol: leftKey,
      tenantCol: leftTenant,
      companyTag: opts.companyTag,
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
    }),
  ]);
  const gapCount = orphans;
  const status = gapCount == null ? "watch" : classifyReconGap(gapCount, leftCount || 0);
  const expected = (leftCount == null ? "—" : leftCount.toLocaleString("en-US")) + " distinct " + leftKey;
  const landed = (rightCount == null ? "—" : rightCount.toLocaleString("en-US")) + " distinct " + rightKey;
  const gapLabel =
    gapCount == null
      ? "Could not count orphans"
      : gapCount === 0
        ? "No missing keys"
        : gapCount.toLocaleString("en-US") + " left keys not on the right table";
  return {
    id: pair.id,
    label: pair.label,
    domainId: pair.domainId,
    status: status,
    expected: expected,
    landed: landed,
    gapCount: gapCount,
    gapLabel: gapLabel,
    note:
      status === "ok"
        ? "Key coverage matches."
        : status === "watch"
          ? "Small mismatch — watch the next extract."
          : "Obvious gap between source expectation and landed keys.",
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
    { table: "nte_customer", required: false },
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
