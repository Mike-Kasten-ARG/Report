import { getCrmSql } from "./db";
import { crmTenantMatchers } from "./accountsModel";
import {
  buildOpportunityPipeline,
  opportunityMatchesQuery,
  parseAmount,
  parseDateField,
  parseOpportunityStage,
  parseProbability,
  pickColumn,
  quoteMatchesQuery,
  requireColumn,
  textField,
  type CrmOpportunity,
  type CrmQuote,
  type OpportunityPipeline,
} from "./opportunityModel";
import { crmOpportunityAccountHref, crmOpportunityHref } from "./opportunityRoutes";

export type { CrmOpportunity, CrmQuote, OpportunityPipeline } from "./opportunityModel";
export { CRM_OPPORTUNITY_STAGES } from "./opportunityModel";

type OpportunityColumns = {
  id: string;
  tenantId: string | null;
  nteCustomerId: string | null;
  contactId: string | null;
  name: string | null;
  stage: string;
  amount: string | null;
  closeDate: string | null;
  probability: string | null;
  owner: string | null;
  notes: string | null;
  lostReason: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  available: string[];
};

type QuoteColumns = {
  id: string;
  tenantId: string | null;
  opportunityId: string | null;
  nteCustomerId: string | null;
  quoteNumber: string | null;
  name: string | null;
  amount: string | null;
  status: string | null;
  validUntil: string | null;
  notes: string | null;
  createdAt: string | null;
  available: string[];
};

type CustomerColumns = {
  id: string;
  name: string;
};

const OPP_ID = ["id", "opportunity_id", "opp_id"];
const OPP_TENANT = ["tenant_id"];
const OPP_CUSTOMER = ["nte_customer_id", "customer_id", "ntecustomerid", "cust_id"];
const OPP_CONTACT = ["contact_id", "nte_contact_id", "ntecontactid"];
const OPP_NAME = ["name", "title", "opportunity_name", "opp_name", "subject"];
const OPP_STAGE = ["stage", "pipeline_stage", "opp_stage", "status"];
const OPP_AMOUNT = ["amount", "value", "expected_amount", "est_amount", "total", "expected_value"];
const OPP_CLOSE = ["expected_close_date", "close_date", "close_dt", "expected_close", "target_close_date"];
const OPP_PROB = ["probability", "win_probability", "win_pct"];
const OPP_OWNER = ["owner", "owner_name", "assigned_to", "salesperson", "salesman"];
const OPP_NOTES = ["notes", "description", "comments"];
const OPP_LOST = ["lost_reason", "loss_reason"];
const OPP_CREATED = ["created_at", "createdon", "insert_date"];
const OPP_UPDATED = ["updated_at", "modified_at", "updatedon"];

const QUOTE_ID = ["id", "quote_id"];
const QUOTE_TENANT = ["tenant_id"];
const QUOTE_OPP = ["opportunity_id", "opp_id"];
const QUOTE_CUSTOMER = ["nte_customer_id", "customer_id", "ntecustomerid"];
const QUOTE_NUMBER = ["quote_number", "quote_no", "quote_num", "number", "quote_id"];
const QUOTE_NAME = ["name", "title", "quote_name", "subject"];
const QUOTE_AMOUNT = ["amount", "total", "quote_amount", "value"];
const QUOTE_STATUS = ["status", "quote_status", "stage"];
const QUOTE_VALID = ["valid_until", "expiration_date", "expiry_date", "expires_at", "valid_to"];
const QUOTE_NOTES = ["notes", "description"];
const QUOTE_CREATED = ["created_at", "createdon"];

const CUST_ID = ["id", "nte_customer_id", "customer_id"];
const CUST_NAME = ["name", "customer_name", "cust_name", "cust_nm"];

let cachedOppCols: OpportunityColumns | null = null;
let cachedQuoteCols: QuoteColumns | null = null;
let cachedCustomerCols: CustomerColumns | null | undefined;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid CRM column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function availableSet(rows: Record<string, unknown>[]): Set<string> {
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name);
    if (name) available.add(name);
  }
  return available;
}

async function loadTableColumns(sql: any, tableName: string): Promise<Set<string>> {
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  return availableSet(rows);
}

async function loadOpportunityColumns(sql: any): Promise<OpportunityColumns> {
  if (cachedOppCols) return cachedOppCols;
  const available = await loadTableColumns(sql, "crm_opportunities");
  if (!available.size) {
    throw new Error("public.crm_opportunities was not found on CRM_DATABASE_URL");
  }
  cachedOppCols = {
    id: requireColumn(available, OPP_ID, "public.crm_opportunities.id"),
    tenantId: pickColumn(available, OPP_TENANT),
    nteCustomerId: pickColumn(available, OPP_CUSTOMER),
    contactId: pickColumn(available, OPP_CONTACT),
    name: pickColumn(available, OPP_NAME),
    stage: requireColumn(available, OPP_STAGE, "public.crm_opportunities.stage"),
    amount: pickColumn(available, OPP_AMOUNT),
    closeDate: pickColumn(available, OPP_CLOSE),
    probability: pickColumn(available, OPP_PROB),
    owner: pickColumn(available, OPP_OWNER),
    notes: pickColumn(available, OPP_NOTES),
    lostReason: pickColumn(available, OPP_LOST),
    createdAt: pickColumn(available, OPP_CREATED),
    updatedAt: pickColumn(available, OPP_UPDATED),
    available: Array.from(available),
  };
  return cachedOppCols;
}

async function loadQuoteColumns(sql: any): Promise<QuoteColumns> {
  if (cachedQuoteCols) return cachedQuoteCols;
  const available = await loadTableColumns(sql, "crm_quotes");
  if (!available.size) {
    throw new Error("public.crm_quotes was not found on CRM_DATABASE_URL");
  }
  cachedQuoteCols = {
    id: requireColumn(available, QUOTE_ID, "public.crm_quotes.id"),
    tenantId: pickColumn(available, QUOTE_TENANT),
    opportunityId: pickColumn(available, QUOTE_OPP),
    nteCustomerId: pickColumn(available, QUOTE_CUSTOMER),
    quoteNumber: pickColumn(available, QUOTE_NUMBER),
    name: pickColumn(available, QUOTE_NAME),
    amount: pickColumn(available, QUOTE_AMOUNT),
    status: pickColumn(available, QUOTE_STATUS),
    validUntil: pickColumn(available, QUOTE_VALID),
    notes: pickColumn(available, QUOTE_NOTES),
    createdAt: pickColumn(available, QUOTE_CREATED),
    available: Array.from(available),
  };
  return cachedQuoteCols;
}

async function loadCustomerColumns(sql: any): Promise<CustomerColumns | null> {
  if (cachedCustomerCols !== undefined) return cachedCustomerCols;
  const available = await loadTableColumns(sql, "nte_customer");
  if (!available.size) {
    cachedCustomerCols = null;
    return null;
  }
  const id = pickColumn(available, CUST_ID);
  const name = pickColumn(available, CUST_NAME);
  cachedCustomerCols = id && name ? { id: id, name: name } : null;
  return cachedCustomerCols;
}

function tenantWhere(col: string | null, matchers: string[], params: unknown[], alias?: string): string {
  if (!col || !matchers.length) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  const prefix = alias ? alias + "." : "";
  return "TRIM(" + prefix + ident(col) + "::text) IN (" + placeholders.join(", ") + ")";
}

function sqlOrNull(col: string | null, alias: string, asName: string): string {
  if (!col) return "NULL::text AS " + asName;
  return alias + "." + ident(col) + "::text AS " + asName;
}

function sqlOrNullNum(col: string | null, alias: string, asName: string): string {
  if (!col) return "NULL::numeric AS " + asName;
  return alias + "." + ident(col) + " AS " + asName;
}

function mapOpportunity(row: Record<string, unknown>, quoteCount = 0): CrmOpportunity | null {
  const id = textField(row.id);
  if (!id) return null;
  const nteCustomerId = textField(row.nte_customer_id);
  const stageRaw = textField(row.stage);
  return {
    id: id,
    nteCustomerId: nteCustomerId,
    accountName: textField(row.account_name),
    accountHref: crmOpportunityAccountHref(nteCustomerId),
    contactId: textField(row.contact_id),
    name: textField(row.name) || "Untitled opportunity",
    stage: parseOpportunityStage(stageRaw),
    stageRaw: stageRaw || "Lead",
    amount: parseAmount(row.amount),
    closeDate: parseDateField(row.close_date),
    probability: parseProbability(row.probability),
    owner: textField(row.owner),
    notes: textField(row.notes),
    lostReason: textField(row.lost_reason),
    quoteCount: quoteCount,
    createdAt: textField(row.created_at),
    updatedAt: textField(row.updated_at),
  };
}

function mapQuote(row: Record<string, unknown>): CrmQuote | null {
  const id = textField(row.id);
  if (!id) return null;
  const opportunityId = textField(row.opportunity_id);
  const nteCustomerId = textField(row.nte_customer_id);
  return {
    id: id,
    opportunityId: opportunityId,
    nteCustomerId: nteCustomerId,
    accountName: textField(row.account_name),
    accountHref: crmOpportunityAccountHref(nteCustomerId),
    opportunityName: textField(row.opportunity_name),
    opportunityHref: crmOpportunityHref(opportunityId),
    quoteNumber: textField(row.quote_number) || id,
    name: textField(row.name),
    amount: parseAmount(row.amount),
    status: textField(row.status),
    validUntil: parseDateField(row.valid_until),
    notes: textField(row.notes),
    createdAt: textField(row.created_at),
  };
}

function opportunitySelect(cols: OpportunityColumns, cust: CustomerColumns | null): string {
  const parts = [
    "o." + ident(cols.id) + "::text AS id",
    sqlOrNull(cols.nteCustomerId, "o", "nte_customer_id"),
    sqlOrNull(cols.contactId, "o", "contact_id"),
    sqlOrNull(cols.name, "o", "name"),
    "o." + ident(cols.stage) + "::text AS stage",
    sqlOrNullNum(cols.amount, "o", "amount"),
    sqlOrNull(cols.closeDate, "o", "close_date"),
    sqlOrNullNum(cols.probability, "o", "probability"),
    sqlOrNull(cols.owner, "o", "owner"),
    sqlOrNull(cols.notes, "o", "notes"),
    sqlOrNull(cols.lostReason, "o", "lost_reason"),
    sqlOrNull(cols.createdAt, "o", "created_at"),
    sqlOrNull(cols.updatedAt, "o", "updated_at"),
  ];
  if (cust && cols.nteCustomerId) {
    parts.push("c." + ident(cust.name) + "::text AS account_name");
  } else {
    parts.push("NULL::text AS account_name");
  }
  return parts.join(",\n        ");
}

function opportunityJoin(cols: OpportunityColumns, cust: CustomerColumns | null): string {
  if (!cust || !cols.nteCustomerId) return "";
  return (
    " LEFT JOIN public.nte_customer c ON TRIM(c." +
    ident(cust.id) +
    "::text) = TRIM(o." +
    ident(cols.nteCustomerId) +
    "::text)"
  );
}

function quoteSelect(cols: QuoteColumns, opp: OpportunityColumns, cust: CustomerColumns | null): string {
  const parts = [
    "q." + ident(cols.id) + "::text AS id",
    sqlOrNull(cols.opportunityId, "q", "opportunity_id"),
    cols.nteCustomerId
      ? sqlOrNull(cols.nteCustomerId, "q", "nte_customer_id")
      : opp.nteCustomerId && cols.opportunityId
        ? sqlOrNull(opp.nteCustomerId, "o", "nte_customer_id")
        : "NULL::text AS nte_customer_id",
    sqlOrNull(cols.quoteNumber, "q", "quote_number"),
    sqlOrNull(cols.name, "q", "name"),
    sqlOrNullNum(cols.amount, "q", "amount"),
    sqlOrNull(cols.status, "q", "status"),
    sqlOrNull(cols.validUntil, "q", "valid_until"),
    sqlOrNull(cols.notes, "q", "notes"),
    sqlOrNull(cols.createdAt, "q", "created_at"),
    cols.opportunityId ? sqlOrNull(opp.name, "o", "opportunity_name") : "NULL::text AS opportunity_name",
  ];
  if (cust && (cols.nteCustomerId || opp.nteCustomerId)) {
    parts.push("c." + ident(cust.name) + "::text AS account_name");
  } else {
    parts.push("NULL::text AS account_name");
  }
  return parts.join(",\n        ");
}

function quoteJoin(cols: QuoteColumns, opp: OpportunityColumns, cust: CustomerColumns | null): string {
  let sql = "";
  if (cols.opportunityId) {
    sql +=
      " LEFT JOIN public.crm_opportunities o ON TRIM(o." +
      ident(opp.id) +
      "::text) = TRIM(q." +
      ident(cols.opportunityId) +
      "::text)";
  }
  const customerCol = cols.nteCustomerId
    ? "q." + ident(cols.nteCustomerId)
    : cols.opportunityId && opp.nteCustomerId
      ? "o." + ident(opp.nteCustomerId)
      : "";
  if (cust && customerCol) {
    sql += " LEFT JOIN public.nte_customer c ON TRIM(c." + ident(cust.id) + "::text) = TRIM(" + customerCol + "::text)";
  }
  return sql;
}

export async function inspectCrmOpportunityTables(): Promise<{
  env: "CRM_DATABASE_URL";
  opportunitiesTable: string;
  quotesTable: string;
  opportunityColumns: string[];
  quoteColumns: string[];
}> {
  const sql = getCrmSql() as any;
  const opp = await loadOpportunityColumns(sql);
  const quotes = await loadQuoteColumns(sql);
  return {
    env: "CRM_DATABASE_URL",
    opportunitiesTable: "public.crm_opportunities",
    quotesTable: "public.crm_quotes",
    opportunityColumns: opp.available.slice(),
    quoteColumns: quotes.available.slice(),
  };
}

export async function listCrmOpportunities(opts: {
  tenantId: string;
  q?: string | null;
  stage?: string | null;
  limit?: number;
}): Promise<{ opportunities: CrmOpportunity[]; pipeline: OpportunityPipeline; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> }> {
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const quoteCols = await loadQuoteColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [];
  const where = [tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o")];
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 400;
  params.push(limit);
  const rows = await queryRows(
    sql,
    `SELECT ${opportunitySelect(cols, cust)}
     FROM public.crm_opportunities o
     ${opportunityJoin(cols, cust)}
     WHERE ${where.join(" AND ")}
     ORDER BY ${cols.closeDate ? "o." + ident(cols.closeDate) + " ASC NULLS LAST, " : ""}o.${ident(cols.id)} ASC
     LIMIT $${params.length}`,
    params
  );

  const quoteParams: unknown[] = [];
  const quoteWhere = [tenantWhere(quoteCols.tenantId, crmTenantMatchers(opts.tenantId), quoteParams, "q")];
  const quoteRows = quoteCols.opportunityId
    ? await queryRows(
        sql,
        `SELECT ${ident(quoteCols.opportunityId)}::text AS opportunity_id, COUNT(*)::int AS quote_count
         FROM public.crm_quotes q
         WHERE ${quoteWhere.join(" AND ")}
         GROUP BY ${ident(quoteCols.opportunityId)}`,
        quoteParams
      )
    : [];
  const countByOpp: Record<string, number> = {};
  for (let i = 0; i < quoteRows.length; i++) {
    const key = textField(quoteRows[i].opportunity_id);
    const n = Number(quoteRows[i].quote_count);
    if (key) countByOpp[key] = Number.isFinite(n) ? n : 0;
  }

  let opportunities: CrmOpportunity[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapOpportunity(rows[i], countByOpp[textField(rows[i].id)] || 0);
    if (mapped) opportunities.push(mapped);
  }
  const q = textField(opts.q);
  if (q) {
    opportunities = opportunities.filter(function (row) {
      return opportunityMatchesQuery(row, q);
    });
  }
  const stageFilter = textField(opts.stage);
  if (stageFilter) {
    const canonical = parseOpportunityStage(stageFilter);
    opportunities = opportunities.filter(function (row) {
      return row.stage === canonical;
    });
  }
  return {
    opportunities: opportunities,
    pipeline: buildOpportunityPipeline(opportunities),
    source: {
      env: "CRM_DATABASE_URL",
      opportunitiesTable: "public.crm_opportunities",
      quotesTable: "public.crm_quotes",
      opportunityColumns: cols.available.slice(),
      quoteColumns: quoteCols.available.slice(),
    },
  };
}

export async function getCrmOpportunity(opts: {
  tenantId: string;
  opportunityId: string;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> } | null> {
  const opportunityId = textField(opts.opportunityId);
  if (!opportunityId) return null;
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const quoteCols = await loadQuoteColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [opportunityId];
  const where = ["o." + ident(cols.id) + "::text = $1", tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o")];
  const rows = await queryRows(
    sql,
    `SELECT ${opportunitySelect(cols, cust)}
     FROM public.crm_opportunities o
     ${opportunityJoin(cols, cust)}
     WHERE ${where.join(" AND ")}
     LIMIT 1`,
    params
  );
  if (!rows.length) return null;
  const quotes = await listQuotesForOpportunity({
    tenantId: opts.tenantId,
    opportunityId: opportunityId,
    sql: sql,
    quoteCols: quoteCols,
    oppCols: cols,
    cust: cust,
  });
  const opportunity = mapOpportunity(rows[0], quotes.length);
  if (!opportunity) return null;
  return {
    opportunity: opportunity,
    quotes: quotes,
    source: {
      env: "CRM_DATABASE_URL",
      opportunitiesTable: "public.crm_opportunities",
      quotesTable: "public.crm_quotes",
      opportunityColumns: cols.available.slice(),
      quoteColumns: quoteCols.available.slice(),
    },
  };
}

async function listQuotesForOpportunity(opts: {
  tenantId: string;
  opportunityId: string;
  sql: any;
  quoteCols: QuoteColumns;
  oppCols: OpportunityColumns;
  cust: CustomerColumns | null;
}): Promise<CrmQuote[]> {
  if (!opts.quoteCols.opportunityId) return [];
  const params: unknown[] = [opts.opportunityId];
  const where = [
    "TRIM(q." + ident(opts.quoteCols.opportunityId) + "::text) = $1",
    tenantWhere(opts.quoteCols.tenantId, crmTenantMatchers(opts.tenantId), params, "q"),
  ];
  const rows = await queryRows(
    opts.sql,
    `SELECT ${quoteSelect(opts.quoteCols, opts.oppCols, opts.cust)}
     FROM public.crm_quotes q
     ${quoteJoin(opts.quoteCols, opts.oppCols, opts.cust)}
     WHERE ${where.join(" AND ")}
     ORDER BY ${opts.quoteCols.createdAt ? "q." + ident(opts.quoteCols.createdAt) + " DESC NULLS LAST, " : ""}q.${ident(opts.quoteCols.id)} ASC`,
    params
  );
  const out: CrmQuote[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapQuote(rows[i]);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function listCrmQuotes(opts: { tenantId: string; q?: string | null; opportunityId?: string | null; limit?: number }): Promise<{
  quotes: CrmQuote[];
  source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>>;
}> {
  const sql = getCrmSql() as any;
  const quoteCols = await loadQuoteColumns(sql);
  const oppCols = await loadOpportunityColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [];
  const where = [tenantWhere(quoteCols.tenantId, crmTenantMatchers(opts.tenantId), params, "q")];
  const opportunityId = textField(opts.opportunityId);
  if (opportunityId && quoteCols.opportunityId) {
    params.push(opportunityId);
    where.push("TRIM(q." + ident(quoteCols.opportunityId) + "::text) = $" + params.length);
  }
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 400;
  params.push(limit);
  const rows = await queryRows(
    sql,
    `SELECT ${quoteSelect(quoteCols, oppCols, cust)}
     FROM public.crm_quotes q
     ${quoteJoin(quoteCols, oppCols, cust)}
     WHERE ${where.join(" AND ")}
     ORDER BY ${quoteCols.createdAt ? "q." + ident(quoteCols.createdAt) + " DESC NULLS LAST, " : ""}q.${ident(quoteCols.id)} ASC
     LIMIT $${params.length}`,
    params
  );
  let quotes: CrmQuote[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapQuote(rows[i]);
    if (mapped) quotes.push(mapped);
  }
  const q = textField(opts.q);
  if (q) {
    quotes = quotes.filter(function (row) {
      return quoteMatchesQuery(row, q);
    });
  }
  return {
    quotes: quotes,
    source: {
      env: "CRM_DATABASE_URL",
      opportunitiesTable: "public.crm_opportunities",
      quotesTable: "public.crm_quotes",
      opportunityColumns: oppCols.available.slice(),
      quoteColumns: quoteCols.available.slice(),
    },
  };
}

export async function updateCrmOpportunityStage(opts: {
  tenantId: string;
  opportunityId: string;
  stage: string;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> } | null> {
  const opportunityId = textField(opts.opportunityId);
  const stage = parseOpportunityStage(opts.stage);
  if (!opportunityId) return null;
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const params: unknown[] = [stage, opportunityId];
  const where = [ident(cols.id) + "::text = $2", tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params)];
  const setParts = [ident(cols.stage) + " = $1"];
  if (cols.updatedAt) setParts.push(ident(cols.updatedAt) + " = NOW()");
  await queryRows(
    sql,
    `UPDATE public.crm_opportunities
     SET ${setParts.join(", ")}
     WHERE ${where.join(" AND ")}`,
    params
  );
  return getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: opportunityId });
}
