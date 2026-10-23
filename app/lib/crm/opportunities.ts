import { polishCompanyName, polishPersonName, polishStatus } from "../format/quality";
import { getCrmSql } from "./db";
import {
  crmTenantMatchers,
  isCrmTenantUuid,
  joinTenantEq,
  nteJoinAny,
  requireCrmTenantMatchers,
  requireNteTenantMatchers,
} from "./accountsModel";
import {
  buildOpportunityPipeline,
  filterOpportunitiesByAccountKeys,
  isRetiredQualifiedStage,
  opportunityMatchesQuery,
  asCrmDateColumn,
  parseAmount,
  parseDateField,
  parseOpportunityStage,
  parseProbability,
  pickColumn,
  quoteMatchesQuery,
  requireColumn,
  textField,
  type CrmOpportunity,
  type CrmOpportunityWrite,
  type CrmQuote,
  type CrmQuoteWrite,
  type OpportunityPipeline,
} from "./opportunityModel";
import { crmOpportunityAccountHref, crmOpportunityHref, crmQuoteHref } from "./opportunityRoutes";
import { isCrmSchemaSetupError, requireCrmTable, crmTableSetupError } from "./schemaErrors";
import { emitOpportunityClosedStageAudit, listCrmOpportunityWonDates } from "./audit";
import { applyOpportunityWonAt } from "./wonDate";
import { asCrmQuote, getWarehouseQuote, listWarehouseQuotes } from "./quoteTruth";
import {
  crmAuthenticatedActor,
  crmRecordActorWrites,
  crmScopeAllowsCustomer,
  crmScopeSeesAll,
  type CrmBookScope,
} from "../auth/crmRoles";

export type { CrmOpportunity, CrmQuote, OpportunityPipeline } from "./opportunityModel";
export { CRM_OPPORTUNITY_STAGES, CRM_OPEN_OPPORTUNITY_STAGES } from "./opportunityModel";
export { buildOpenOpportunitiesDash } from "./opportunitiesDash";
export type { OpenOpportunitiesDash } from "./opportunitiesDash";

type OpportunityColumns = {
  id: string;
  idDataType: string;
  idHasDefault: boolean;
  tenantId: string | null;
  nteCustomerId: string | null;
  contactId: string | null;
  name: string | null;
  stage: string;
  amount: string | null;
  closeDate: string | null;
  probability: string | null;
  owner: string | null;
  createdBy: string | null;
  createdById: string | null;
  notes: string | null;
  lostReason: string | null;
  nextAction: string | null;
  nextActionDue: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  wonAt: string | null;
  actualCloseDate: string | null;
  available: string[];
};

type QuoteColumns = {
  id: string;
  idDataType: string;
  idHasDefault: boolean;
  tenantId: string | null;
  opportunityId: string | null;
  nteCustomerId: string | null;
  quoteNumber: string | null;
  name: string | null;
  amount: string | null;
  status: string | null;
  validUntil: string | null;
  notes: string | null;
  createdBy: string | null;
  createdById: string | null;
  createdAt: string | null;
  available: string[];
};

type CustomerColumns = {
  id: string;
  name: string;
  tenantId: string | null;
  informCustomerId: string | null;
  accountNumber: string | null;
};

const OPP_ID = ["id", "opportunity_id", "opp_id"];
const OPP_TENANT = ["tenant_id"];
const OPP_CUSTOMER = ["nte_customer_id", "customer_id", "ntecustomerid", "cust_id"];
const OPP_CONTACT = ["contact_id", "nte_contact_id", "ntecontactid"];
const OPP_NAME = ["name", "title", "opportunity_name", "opp_name", "subject"];
const OPP_STAGE = ["stage", "pipeline_stage", "opp_stage", "status"];
const OPP_AMOUNT = ["amount", "value", "expected_amount", "est_amount", "total", "expected_value"];
const OPP_CLOSE = ["expected_close_date", "close_date", "close_dt", "expected_close", "target_close_date"];
const OPP_WON_AT = ["won_at", "won_date", "actual_close_date", "actual_close", "closed_at", "closed_won_date"];
const OPP_ACTUAL_CLOSE = ["actual_close_date", "actual_close"];
const OPP_PROB = ["probability", "win_probability", "win_pct"];
const OPP_OWNER = ["owner", "owner_name", "assigned_to", "salesperson", "salesman"];
const OPP_CREATED_BY = ["created_by", "createdby", "actor_label", "actor"];
const OPP_CREATED_BY_ID = ["created_by_id", "actor_id", "actor_user_id"];
const OPP_NOTES = ["notes", "description", "comments"];
const OPP_LOST = ["lost_reason", "loss_reason"];
const OPP_NEXT_ACTION = ["next_action", "nextaction"];
const OPP_NEXT_ACTION_DUE = ["next_action_due", "nextactiondue"];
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
const CUST_TENANT = ["tenant_id"];
const CUST_INFORM = ["inform_customer_id", "inform_cust_id", "cust_num"];
const CUST_ACCOUNT = ["account_number", "account_no", "acct_num", "cust_num"];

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
  try {
    const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
    if (Array.isArray(result)) return result as Record<string, unknown>[];
    if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
    return [];
  } catch (e: unknown) {
    if (!isCrmSchemaSetupError(e)) throw e;
    const lower = text.toLowerCase();
    const quotes = lower.indexOf("crm_quotes") >= 0;
    const customer = lower.indexOf("nte_customer") >= 0 && lower.indexOf("crm_opportunities") < 0 && !quotes;
    const table = quotes ? "public.crm_quotes" : customer ? "public.nte_customer" : "public.crm_opportunities";
    throw new Error(
      crmTableSetupError({
        table: table,
        privileges: customer ? "SELECT" : "SELECT, INSERT, UPDATE",
        error: e,
        inform: customer,
      })
    );
  }
}

async function loadTableColumns(sql: any, tableName: string): Promise<{
  available: Set<string>;
  meta: Record<string, { dataType: string; hasDefault: boolean }>;
}> {
  const rows = await queryRows(
    sql,
    `SELECT column_name, data_type, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  const available = new Set<string>();
  const meta: Record<string, { dataType: string; hasDefault: boolean }> = {};
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name);
    if (!name) continue;
    available.add(name);
    meta[name] = {
      dataType: textField(rows[i].data_type).toLowerCase(),
      hasDefault: textField(rows[i].column_default) !== "",
    };
  }
  return { available: available, meta: meta };
}

function idDefaultSql(dataType: string, hasDefault: boolean): string | null {
  if (hasDefault) return null;
  if (dataType.indexOf("uuid") >= 0) return "gen_random_uuid()";
  if (dataType.indexOf("int") >= 0) return null;
  return "gen_random_uuid()::text";
}

async function loadOpportunityColumns(sql: any): Promise<OpportunityColumns> {
  if (cachedOppCols) return cachedOppCols;
  const loaded = await loadTableColumns(sql, "crm_opportunities");
  const available = loaded.available;
  if (!available.size) {
    await requireCrmTable(sql, "crm_opportunities", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_opportunities was not found on CRM_DATABASE_URL");
  }
  const id = requireColumn(available, OPP_ID, "public.crm_opportunities.id");
  const idMeta = loaded.meta[id] || { dataType: "text", hasDefault: false };
  cachedOppCols = {
    id: id,
    idDataType: idMeta.dataType,
    idHasDefault: idMeta.hasDefault,
    tenantId: pickColumn(available, OPP_TENANT),
    nteCustomerId: pickColumn(available, OPP_CUSTOMER),
    contactId: pickColumn(available, OPP_CONTACT),
    name: pickColumn(available, OPP_NAME),
    stage: requireColumn(available, OPP_STAGE, "public.crm_opportunities.stage"),
    amount: pickColumn(available, OPP_AMOUNT),
    closeDate: pickColumn(available, OPP_CLOSE),
    probability: pickColumn(available, OPP_PROB),
    owner: pickColumn(available, OPP_OWNER),
    createdBy: pickColumn(available, OPP_CREATED_BY),
    createdById: pickColumn(available, OPP_CREATED_BY_ID),
    notes: pickColumn(available, OPP_NOTES),
    lostReason: pickColumn(available, OPP_LOST),
    nextAction: pickColumn(available, OPP_NEXT_ACTION),
    nextActionDue: pickColumn(available, OPP_NEXT_ACTION_DUE),
    createdAt: pickColumn(available, OPP_CREATED),
    updatedAt: pickColumn(available, OPP_UPDATED),
    wonAt: pickColumn(available, OPP_WON_AT),
    actualCloseDate: pickColumn(available, OPP_ACTUAL_CLOSE),
    available: Array.from(available),
  };
  return cachedOppCols;
}

async function loadQuoteColumns(sql: any): Promise<QuoteColumns> {
  if (cachedQuoteCols) return cachedQuoteCols;
  const loaded = await loadTableColumns(sql, "crm_quotes");
  const available = loaded.available;
  if (!available.size) {
    await requireCrmTable(sql, "crm_quotes", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_quotes was not found on CRM_DATABASE_URL");
  }
  const id = requireColumn(available, QUOTE_ID, "public.crm_quotes.id");
  const idMeta = loaded.meta[id] || { dataType: "text", hasDefault: false };
  cachedQuoteCols = {
    id: id,
    idDataType: idMeta.dataType,
    idHasDefault: idMeta.hasDefault,
    tenantId: pickColumn(available, QUOTE_TENANT),
    opportunityId: pickColumn(available, QUOTE_OPP),
    nteCustomerId: pickColumn(available, QUOTE_CUSTOMER),
    quoteNumber: pickColumn(available, QUOTE_NUMBER),
    name: pickColumn(available, QUOTE_NAME),
    amount: pickColumn(available, QUOTE_AMOUNT),
    status: pickColumn(available, QUOTE_STATUS),
    validUntil: pickColumn(available, QUOTE_VALID),
    notes: pickColumn(available, QUOTE_NOTES),
    createdBy: pickColumn(available, OPP_CREATED_BY),
    createdById: pickColumn(available, OPP_CREATED_BY_ID),
    createdAt: pickColumn(available, QUOTE_CREATED),
    available: Array.from(available),
  };
  return cachedQuoteCols;
}

async function loadQuoteColumnsMaybe(sql: any): Promise<QuoteColumns | null> {
  try {
    return await loadQuoteColumns(sql);
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) return null;
    throw e;
  }
}

async function loadCustomerColumns(sql: any): Promise<CustomerColumns | null> {
  if (cachedCustomerCols !== undefined) return cachedCustomerCols;
  try {
    const loaded = await loadTableColumns(sql, "nte_customer");
    const available = loaded.available;
    if (!available.size) {
      cachedCustomerCols = null;
      return null;
    }
    const id = pickColumn(available, CUST_ID);
    const name = pickColumn(available, CUST_NAME);
    cachedCustomerCols =
      id && name
        ? {
            id: id,
            name: name,
            tenantId: pickColumn(available, CUST_TENANT),
            informCustomerId: pickColumn(available, CUST_INFORM),
            accountNumber: pickColumn(available, CUST_ACCOUNT),
          }
        : null;
    return cachedCustomerCols;
  } catch (e: unknown) {
    if (isCrmSchemaSetupError(e)) {
      cachedCustomerCols = null;
      return null;
    }
    throw e;
  }
}

function customerBookFields(cust: CustomerColumns): string[] {
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  const candidates = [cust.informCustomerId, cust.accountNumber];
  for (let i = 0; i < candidates.length; i++) {
    const col = candidates[i];
    if (!col || seen[col]) continue;
    seen[col] = true;
    out.push(col);
  }
  return out;
}

function salesmanKeysInSql(keys: string[], params: unknown[]): string {
  params.push(keys.join("\u001f"));
  return (
    "(SELECT LOWER(TRIM(x)) FROM unnest(string_to_array($" +
    params.length +
    "::text, chr(31))) AS x WHERE NULLIF(TRIM(x), '') IS NOT NULL)"
  );
}

/** Salesperson/manager book = Inform cust_num from nte_so_h, matched onto nte_customer. */
function customerBookWhere(
  cust: CustomerColumns | null,
  oppCustomerCol: string | null,
  scope: CrmBookScope | null | undefined,
  params: unknown[]
): string {
  if (crmScopeSeesAll(scope)) return "TRUE";
  const nums = scope && scope.customerNums ? scope.customerNums : [];
  if (!nums.length) return "FALSE";
  if (!cust || !oppCustomerCol) return "FALSE";
  const fields = customerBookFields(cust);
  if (!fields.length) return "FALSE";
  const inList = salesmanKeysInSql(nums, params);
  const parts: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    parts.push("LOWER(TRIM(COALESCE(c." + ident(fields[i]) + "::text, ''))) IN " + inList);
  }
  return "(" + parts.join(" OR ") + ")";
}

function normalizeAccountKeys(keys?: string[] | null): string[] {
  const out: string[] = [];
  const seen: Record<string, true> = {};
  const list = Array.isArray(keys) ? keys : [];
  for (let i = 0; i < list.length; i++) {
    const key = textField(list[i]);
    if (!key) continue;
    const folded = key.toLowerCase();
    if (seen[folded]) continue;
    seen[folded] = true;
    out.push(key);
  }
  return out;
}

/** Match crm_opportunities onto nte_customer by UUID / Inform cust_num / account number — not name. */
function accountKeysWhere(
  cust: CustomerColumns | null,
  oppCustomerCol: string | null,
  keys: string[],
  params: unknown[]
): string {
  if (!keys.length) return "TRUE";
  const inList = salesmanKeysInSql(keys, params);
  const parts: string[] = [];
  if (oppCustomerCol) {
    parts.push("LOWER(TRIM(COALESCE(o." + ident(oppCustomerCol) + "::text, ''))) IN " + inList);
  }
  if (cust) {
    if (cust.id) parts.push("LOWER(TRIM(COALESCE(c." + ident(cust.id) + "::text, ''))) IN " + inList);
    if (cust.informCustomerId) {
      parts.push("LOWER(TRIM(COALESCE(c." + ident(cust.informCustomerId) + "::text, ''))) IN " + inList);
    }
    if (cust.accountNumber && cust.accountNumber !== cust.informCustomerId) {
      parts.push("LOWER(TRIM(COALESCE(c." + ident(cust.accountNumber) + "::text, ''))) IN " + inList);
    }
  }
  return parts.length ? "(" + parts.join(" OR ") + ")" : "TRUE";
}

/** Assigned opps also match owner codes (H, Ct, Sb). Unassigned is not a team code. */
function ownerBookWhere(
  ownerCol: string | null,
  scope: CrmBookScope | null | undefined,
  params: unknown[],
  alias = "o"
): string {
  if (crmScopeSeesAll(scope)) return "TRUE";
  const keys = scope && scope.salesmanKeys ? scope.salesmanKeys : [];
  if (!keys.length || !ownerCol) return "FALSE";
  const inList = salesmanKeysInSql(keys, params);
  return "LOWER(TRIM(COALESCE(" + alias + "." + ident(ownerCol) + "::text, ''))) IN " + inList;
}

function opportunityBookWhere(
  cust: CustomerColumns | null,
  oppCustomerCol: string | null,
  ownerCol: string | null,
  scope: CrmBookScope | null | undefined,
  params: unknown[]
): string {
  if (crmScopeSeesAll(scope)) return "TRUE";
  const customerSql = customerBookWhere(cust, oppCustomerCol, scope, params);
  const ownerSql = ownerBookWhere(ownerCol, scope, params, "o");
  if (customerSql === "FALSE" && ownerSql === "FALSE") return "FALSE";
  if (customerSql === "FALSE") return ownerSql;
  if (ownerSql === "FALSE") return customerSql;
  return "(" + customerSql + " OR " + ownerSql + ")";
}

function tenantWhere(col: string | null, matchers: string[], params: unknown[], alias?: string): string {
  if (!matchers.length) throw new Error("Select a tenant");
  if (!col) return "TRUE";
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  const prefix = alias ? alias + "." : "";
  return "TRIM(" + prefix + ident(col) + "::text) IN (" + placeholders.join(", ") + ")";
}

/** DATE::text is YYYY-MM-DD; timestamptz::text keeps the offset for NY. */
function sqlOrNull(col: string | null, alias: string, asName: string): string {
  if (!col) return "NULL::text AS " + asName;
  return alias + "." + ident(col) + "::text AS " + asName;
}

function sqlOrNullNum(col: string | null, alias: string, asName: string): string {
  if (!col) return "NULL::numeric AS " + asName;
  return alias + "." + ident(col) + " AS " + asName;
}

export function mapOpportunity(row: Record<string, unknown>, quoteCount = 0): CrmOpportunity | null {
  const id = textField(row.id);
  if (!id) return null;
  const nteCustomerId = textField(row.nte_customer_id);
  const stageRaw = textField(row.stage);
  return {
    id: id,
    nteCustomerId: nteCustomerId,
    informCustomerId: textField(row.inform_customer_id),
    accountNumber: textField(row.account_number),
    accountName: polishCompanyName(row.account_name),
    accountHref: crmOpportunityAccountHref(nteCustomerId),
    contactId: textField(row.contact_id),
    name: polishCompanyName(row.name) || "Untitled opportunity",
    stage: parseOpportunityStage(stageRaw),
    stageRaw: stageRaw || "Lead",
    amount: parseAmount(row.amount),
    closeDate: asCrmDateColumn(row.close_date),
    probability: parseProbability(row.probability),
    owner: polishPersonName(row.owner),
    notes: textField(row.notes),
    lostReason: textField(row.lost_reason),
    nextAction: textField(row.next_action),
    nextActionDue: parseDateField(row.next_action_due),
    quoteCount: quoteCount,
    createdAt: textField(row.created_at),
    updatedAt: textField(row.updated_at),
    wonAt: textField(row.won_at),
    actualCloseDate: asCrmDateColumn(row.actual_close_date),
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
    accountName: polishCompanyName(row.account_name),
    accountHref: crmOpportunityAccountHref(nteCustomerId),
    opportunityName: polishCompanyName(row.opportunity_name),
    opportunityHref: crmOpportunityHref(opportunityId),
    quoteNumber: textField(row.quote_number) || id,
    name: polishCompanyName(row.name),
    amount: parseAmount(row.amount),
    status: polishStatus(row.status),
    validUntil: parseDateField(row.valid_until),
    notes: textField(row.notes),
    createdAt: textField(row.created_at),
    href: crmQuoteHref(textField(row.quote_number) || id),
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
    sqlOrNull(cols.nextAction, "o", "next_action"),
    sqlOrNull(cols.nextActionDue, "o", "next_action_due"),
    sqlOrNull(cols.createdAt, "o", "created_at"),
    sqlOrNull(cols.updatedAt, "o", "updated_at"),
    sqlOrNull(cols.wonAt, "o", "won_at"),
    sqlOrNull(cols.actualCloseDate, "o", "actual_close_date"),
  ];
  if (cust && cols.nteCustomerId) {
    parts.push("c." + ident(cust.name) + "::text AS account_name");
    parts.push(
      cust.informCustomerId
        ? "c." + ident(cust.informCustomerId) + "::text AS inform_customer_id"
        : "NULL::text AS inform_customer_id"
    );
    parts.push(
      cust.accountNumber
        ? "c." + ident(cust.accountNumber) + "::text AS account_number"
        : "NULL::text AS account_number"
    );
  } else {
    parts.push("NULL::text AS account_name");
    parts.push("NULL::text AS inform_customer_id");
    parts.push("NULL::text AS account_number");
  }
  return parts.join(",\n        ");
}

export function opportunityJoin(
  cols: OpportunityColumns,
  cust: CustomerColumns | null,
  matchers: string[],
  params: unknown[]
): string {
  if (!cust || !cols.nteCustomerId) return "";
  return (
    " LEFT JOIN public.nte_customer c ON " +
    nteJoinAny("c", cust.tenantId, matchers, params) +
    " AND TRIM(c." +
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

async function migrateQualifiedOpportunityStages(
  sql: any,
  cols: OpportunityColumns,
  tenantId: string
): Promise<void> {
  try {
    const params: unknown[] = ["Quote"];
    const where = [
      tenantWhere(cols.tenantId, crmTenantMatchers(tenantId), params),
      "LOWER(REGEXP_REPLACE(TRIM(" + ident(cols.stage) + "::text), '[^a-z]', '', 'g')) IN ('qualified', 'qualify')",
    ];
    const setParts = [ident(cols.stage) + " = $1"];
    if (cols.updatedAt) setParts.push(ident(cols.updatedAt) + " = NOW()");
    await queryRows(
      sql,
      `UPDATE public.crm_opportunities
       SET ${setParts.join(", ")}
       WHERE ${where.join(" AND ")}`,
      params
    );
  } catch (e: any) {
    console.error("[crm-opportunities] Qualified → Quote migrate skipped", e && e.message ? e.message : e);
  }
}

export function quoteJoin(
  cols: QuoteColumns,
  opp: OpportunityColumns,
  cust: CustomerColumns | null,
  matchers: string[],
  params: unknown[]
): string {
  let sql = "";
  if (cols.opportunityId) {
    sql +=
      " LEFT JOIN public.crm_opportunities o ON " +
      joinTenantEq("o", opp.tenantId, "q", cols.tenantId) +
      " AND TRIM(o." +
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
    sql +=
      " LEFT JOIN public.nte_customer c ON " +
      nteJoinAny("c", cust.tenantId, matchers, params) +
      " AND TRIM(c." +
      ident(cust.id) +
      "::text) = TRIM(" +
      customerCol +
      "::text)";
  }
  return sql;
}

function opportunitySource(cols: OpportunityColumns, quoteCols: QuoteColumns | null) {
  return {
    env: "CRM_DATABASE_URL" as const,
    opportunitiesTable: "public.crm_opportunities",
    quotesTable: "public.crm_quotes",
    opportunityColumns: cols.available.slice(),
    quoteColumns: quoteCols ? quoteCols.available.slice() : [],
  };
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
  const quotes = await loadQuoteColumnsMaybe(sql);
  return opportunitySource(opp, quotes);
}

export async function listCrmOpportunities(opts: {
  tenantId: string;
  companyTag?: string | null;
  q?: string | null;
  accountKeys?: string[] | null;
  stage?: string | null;
  nteCustomerId?: string | null;
  limit?: number;
  scope?: CrmBookScope | null;
}): Promise<{ opportunities: CrmOpportunity[]; pipeline: OpportunityPipeline; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> }> {
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const quoteCols = await loadQuoteColumnsMaybe(sql);
  const cust = await loadCustomerColumns(sql);
  await migrateQualifiedOpportunityStages(sql, cols, opts.tenantId);
  const accountKeys = normalizeAccountKeys(opts.accountKeys);
  const params: unknown[] = [];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const where = [
    tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o"),
    opportunityBookWhere(cust, cols.nteCustomerId, cols.owner, opts.scope, params),
    accountKeysWhere(cust, cols.nteCustomerId, accountKeys, params),
  ];
  const accountId = textField(opts.nteCustomerId);
  if (accountId && cols.nteCustomerId) {
    params.push(accountId);
    where.push("TRIM(COALESCE(o." + ident(cols.nteCustomerId) + "::text, '')) = $" + params.length);
  }
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 400;
  const joinSql = opportunityJoin(cols, cust, nte, params);
  params.push(limit);
  const limitSlot = params.length;
  const rows = await queryRows(
    sql,
    `SELECT ${opportunitySelect(cols, cust)}
     FROM public.crm_opportunities o
     ${joinSql}
     WHERE ${where.join(" AND ")}
     ORDER BY ${cols.closeDate ? "o." + ident(cols.closeDate) + " ASC NULLS LAST, " : ""}o.${ident(cols.id)} ASC
     LIMIT $${limitSlot}`,
    params
  );

  const quoteParams: unknown[] = [];
  const quoteWhere = quoteCols ? [tenantWhere(quoteCols.tenantId, crmTenantMatchers(opts.tenantId), quoteParams, "q")] : [];
  const quoteRows =
    quoteCols && quoteCols.opportunityId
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
  if (accountKeys.length) {
    opportunities = filterOpportunitiesByAccountKeys(opportunities, accountKeys);
  }
  const stageFilter = textField(opts.stage);
  if (stageFilter) {
    const canonical = parseOpportunityStage(stageFilter);
    opportunities = opportunities.filter(function (row) {
      return row.stage === canonical;
    });
  }
  try {
    const ids: string[] = [];
    for (let i = 0; i < opportunities.length; i++) {
      if (opportunities[i].id) ids.push(opportunities[i].id);
    }
    opportunities = applyOpportunityWonAt(opportunities, await listCrmOpportunityWonDates(opts.tenantId, ids));
  } catch (reason: unknown) {
    const message =
      reason && (reason as Error).message ? String((reason as Error).message) : String(reason);
    console.error("[crm-won-dates] apply failed", message);
  }
  return {
    opportunities: opportunities,
    pipeline: buildOpportunityPipeline(opportunities),
    source: opportunitySource(cols, quoteCols),
  };
}

export async function getCrmOpportunity(opts: {
  tenantId: string;
  companyTag?: string | null;
  opportunityId: string;
  scope?: CrmBookScope | null;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> } | null> {
  const opportunityId = textField(opts.opportunityId);
  if (!opportunityId) return null;
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const quoteCols = await loadQuoteColumnsMaybe(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [opportunityId];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const where = [
    "o." + ident(cols.id) + "::text = $1",
    tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o"),
    opportunityBookWhere(cust, cols.nteCustomerId, cols.owner, opts.scope, params),
  ];
  const rows = await queryRows(
    sql,
    `SELECT ${opportunitySelect(cols, cust)}
     FROM public.crm_opportunities o
     ${opportunityJoin(cols, cust, nte, params)}
     WHERE ${where.join(" AND ")}
     LIMIT 1`,
    params
  );
  if (!rows.length) return null;
  const quotes = quoteCols
    ? await listQuotesForOpportunity({
        tenantId: opts.tenantId,
        companyTag: opts.companyTag,
        opportunityId: opportunityId,
        sql: sql,
        quoteCols: quoteCols,
        oppCols: cols,
        cust: cust,
      })
    : [];
  const opportunity = mapOpportunity(rows[0], quotes.length);
  if (!opportunity) return null;
  return {
    opportunity: opportunity,
    quotes: quotes,
    source: opportunitySource(cols, quoteCols),
  };
}

export type CrmOpportunityTodayLabel = {
  id: string;
  name: string;
  accountName: string;
  nteCustomerId: string;
  contactId: string;
  stage: string;
};

/** Live opportunity name / account / contact for Today salesperson cards. */
export async function listCrmOpportunityTodayLabels(opts: {
  tenantId: string;
  companyTag?: string | null;
  opportunityIds: string[];
}): Promise<Record<string, CrmOpportunityTodayLabel>> {
  const unique: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < opts.opportunityIds.length; i++) {
    const id = textField(opts.opportunityIds[i]);
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    unique.push(id);
  }
  if (!unique.length) return {};
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const placeholders: string[] = [];
  for (let i = 0; i < unique.length; i++) {
    params.push(unique[i]);
    placeholders.push("LOWER(TRIM($" + params.length + "::text))");
  }
  const where = [
    "LOWER(TRIM(o." + ident(cols.id) + "::text)) IN (" + placeholders.join(", ") + ")",
    tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o"),
  ];
  const rows = await queryRows(
    sql,
    `SELECT ${opportunitySelect(cols, cust)}
     FROM public.crm_opportunities o
     ${opportunityJoin(cols, cust, nte, params)}
     WHERE ${where.join(" AND ")}`,
    params
  );
  const out: Record<string, CrmOpportunityTodayLabel> = {};
  for (let i = 0; i < rows.length; i++) {
    const mapped = mapOpportunity(rows[i]);
    if (!mapped) continue;
    const label: CrmOpportunityTodayLabel = {
      id: mapped.id,
      name: mapped.name === "Untitled opportunity" ? "" : mapped.name,
      accountName: mapped.accountName,
      nteCustomerId: mapped.nteCustomerId,
      contactId: mapped.contactId,
      stage: mapped.stage,
    };
    out[mapped.id] = label;
    out[mapped.id.toLowerCase()] = label;
  }
  return out;
}

/** Live crm_opportunities.stage for Today cards — same column probe as getCrmOpportunity. */
export async function listCrmOpportunityStages(opts: {
  tenantId: string;
  opportunityIds: string[];
}): Promise<Record<string, string>> {
  const unique: string[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < opts.opportunityIds.length; i++) {
    const id = textField(opts.opportunityIds[i]);
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    unique.push(id);
  }
  if (!unique.length) return {};
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const params: unknown[] = [];
  const placeholders: string[] = [];
  for (let i = 0; i < unique.length; i++) {
    params.push(unique[i]);
    placeholders.push("LOWER(TRIM($" + params.length + "::text))");
  }
  const where = [
    "LOWER(TRIM(o." + ident(cols.id) + "::text)) IN (" + placeholders.join(", ") + ")",
    tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params, "o"),
  ];
  const rows = await queryRows(
    sql,
    `SELECT o.${ident(cols.id)}::text AS id,
            o.${ident(cols.stage)}::text AS stage
     FROM public.crm_opportunities o
     WHERE ${where.join(" AND ")}`,
    params
  );
  const out: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) {
    const id = textField(rows[i].id);
    const raw = textField(rows[i].stage);
    if (!id || !raw) continue;
    const stage = parseOpportunityStage(raw);
    out[id] = stage;
    out[id.toLowerCase()] = stage;
  }
  return out;
}

async function listQuotesForOpportunity(opts: {
  tenantId: string;
  companyTag?: string | null;
  opportunityId: string;
  sql: any;
  quoteCols: QuoteColumns;
  oppCols: OpportunityColumns;
  cust: CustomerColumns | null;
}): Promise<CrmQuote[]> {
  if (!opts.quoteCols.opportunityId) return [];
  const params: unknown[] = [opts.opportunityId];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const where = [
    "TRIM(q." + ident(opts.quoteCols.opportunityId) + "::text) = $1",
    tenantWhere(opts.quoteCols.tenantId, crmTenantMatchers(opts.tenantId), params, "q"),
  ];
  const rows = await queryRows(
    opts.sql,
    `SELECT ${quoteSelect(opts.quoteCols, opts.oppCols, opts.cust)}
     FROM public.crm_quotes q
     ${quoteJoin(opts.quoteCols, opts.oppCols, opts.cust, nte, params)}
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

export async function listCrmQuotes(opts: {
  tenantId: string;
  companyTag?: string | null;
  q?: string | null;
  opportunityId?: string | null;
  status?: string | null;
  limit?: number;
  skipSummary?: boolean;
  scope?: CrmBookScope | null;
  owner?: string | null;
  assignedNums?: string[] | null;
}): Promise<{
  quotes: CrmQuote[];
  source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> & {
    warehouseTable?: string;
    ignored?: string[];
    summary?: import("./quoteTruthModel").CrmWarehouseQuoteSummary;
    truncated?: boolean;
  };
}> {
  if (!textField(opts.opportunityId)) {
    const loaded = await listWarehouseQuotes({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      q: opts.q,
      status: opts.status,
      limit: opts.limit,
      skipSummary: opts.skipSummary,
      scope: opts.scope,
      owner: opts.owner,
      assignedNums: opts.assignedNums,
    });
    return {
      quotes: loaded.quotes.map(asCrmQuote),
      source: {
        env: "CRM_DATABASE_URL",
        opportunitiesTable: "public.crm_opportunities",
        quotesTable: loaded.source.table,
        opportunityColumns: [],
        quoteColumns: ["order_num", "cust_num", "ord_val", "all_status"],
        warehouseTable: loaded.source.table,
        ignored: loaded.source.ignored,
        summary: loaded.summary,
        truncated: loaded.truncated,
      },
    };
  }
  requireCrmTenantMatchers(opts.tenantId);
  const sql = getCrmSql() as any;
  const quoteCols = await loadQuoteColumns(sql);
  const oppCols = await loadOpportunityColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const quoteCustomerCol = quoteCols.nteCustomerId || (quoteCols.opportunityId ? oppCols.nteCustomerId : null);
  const where = [
    tenantWhere(quoteCols.tenantId, crmTenantMatchers(opts.tenantId), params, "q"),
    customerBookWhere(cust, quoteCustomerCol, opts.scope, params),
  ];
  const opportunityId = textField(opts.opportunityId);
  if (opportunityId && quoteCols.opportunityId) {
    params.push(opportunityId);
    where.push("TRIM(q." + ident(quoteCols.opportunityId) + "::text) = $" + params.length);
  }
  const limit = Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 400;
  const joinSql = quoteJoin(quoteCols, oppCols, cust, nte, params);
  params.push(limit);
  const limitSlot = params.length;
  const rows = await queryRows(
    sql,
    `SELECT ${quoteSelect(quoteCols, oppCols, cust)}
     FROM public.crm_quotes q
     ${joinSql}
     WHERE ${where.join(" AND ")}
     ORDER BY ${quoteCols.createdAt ? "q." + ident(quoteCols.createdAt) + " DESC NULLS LAST, " : ""}q.${ident(quoteCols.id)} ASC
     LIMIT $${limitSlot}`,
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

export async function getCrmQuote(opts: {
  tenantId: string;
  companyTag?: string | null;
  quoteId: string;
  scope?: CrmBookScope | null;
}): Promise<{
  quote: CrmQuote;
  source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> & { warehouseTable?: string; ignored?: string[] };
  detail?: Awaited<ReturnType<typeof getWarehouseQuote>>;
} | null> {
  const quoteId = textField(opts.quoteId);
  if (!quoteId) return null;
  if (!isCrmTenantUuid(quoteId)) {
    const warehouse = await getWarehouseQuote({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      quoteId: quoteId,
      scope: opts.scope,
    });
    if (warehouse) {
      if (!crmScopeAllowsCustomer(opts.scope, warehouse.custNum)) return null;
      return {
        quote: asCrmQuote(warehouse),
        detail: warehouse,
        source: {
          env: "CRM_DATABASE_URL",
          opportunitiesTable: "public.crm_opportunities",
          quotesTable: warehouse.sourceTable,
          opportunityColumns: [],
          quoteColumns: ["order_num", "cust_num", "ord_val", "all_status"],
          warehouseTable: warehouse.sourceTable,
          ignored: ["public.quotes_header", "public.quotes_converted", "public.quotes_detail"],
        },
      };
    }
  }
  requireCrmTenantMatchers(opts.tenantId);
  const sql = getCrmSql() as any;
  const quoteCols = await loadQuoteColumns(sql);
  const oppCols = await loadOpportunityColumns(sql);
  const cust = await loadCustomerColumns(sql);
  const params: unknown[] = [quoteId];
  const nte = requireNteTenantMatchers(opts.tenantId, opts.companyTag);
  const quoteCustomerCol = quoteCols.nteCustomerId || (quoteCols.opportunityId ? oppCols.nteCustomerId : null);
  const where = [
    "q." + ident(quoteCols.id) + "::text = $1",
    tenantWhere(quoteCols.tenantId, crmTenantMatchers(opts.tenantId), params, "q"),
    customerBookWhere(cust, quoteCustomerCol, opts.scope, params),
  ];
  const rows = await queryRows(
    sql,
    `SELECT ${quoteSelect(quoteCols, oppCols, cust)}
     FROM public.crm_quotes q
     ${quoteJoin(quoteCols, oppCols, cust, nte, params)}
     WHERE ${where.join(" AND ")}
     LIMIT 1`,
    params
  );
  if (!rows.length) return null;
  const quote = mapQuote(rows[0]);
  if (!quote) return null;
  return {
    quote: quote,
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
  scope?: CrmBookScope | null;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> } | null> {
  const existing = await getCrmOpportunity({
    tenantId: opts.tenantId,
    opportunityId: opts.opportunityId,
    scope: opts.scope,
  });
  const data = await updateCrmOpportunity({
    tenantId: opts.tenantId,
    opportunityId: opts.opportunityId,
    patch: { stage: parseOpportunityStage(opts.stage) },
    fields: ["stage"],
    scope: opts.scope,
  });
  if (data) {
    await emitOpportunityClosedStageAudit({
      tenantId: opts.tenantId,
      actorId: opts.actorId,
      actorLabel: opts.actorLabel,
      previousStage: existing && existing.opportunity ? existing.opportunity.stage : "",
      opportunity: data.opportunity,
    });
  }
  return data;
}

function pushAssign(cols: string[], params: unknown[], col: string | null, value: unknown) {
  if (!col) return;
  params.push(value);
  cols.push(ident(col) + " = $" + params.length);
}

export async function updateCrmOpportunity(opts: {
  tenantId: string;
  opportunityId: string;
  patch: Partial<CrmOpportunityWrite>;
  fields: string[];
  scope?: CrmBookScope | null;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> } | null> {
  const opportunityId = textField(opts.opportunityId);
  if (!opportunityId) return null;
  const existing = await getCrmOpportunity({
    tenantId: opts.tenantId,
    opportunityId: opportunityId,
    scope: opts.scope,
  });
  if (!existing) return null;
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const params: unknown[] = [];
  const setParts: string[] = [];
  const fields = opts.fields;
  const has = function (key: string) {
    return fields.indexOf(key) >= 0;
  };
  if (has("name") && cols.name) pushAssign(setParts, params, cols.name, opts.patch.name || "");
  if (has("stage")) pushAssign(setParts, params, cols.stage, parseOpportunityStage(opts.patch.stage));
  if (has("nteCustomerId") && cols.nteCustomerId) pushAssign(setParts, params, cols.nteCustomerId, opts.patch.nteCustomerId || null);
  if (has("contactId") && cols.contactId) pushAssign(setParts, params, cols.contactId, opts.patch.contactId || null);
  if (has("amount") && cols.amount) pushAssign(setParts, params, cols.amount, opts.patch.amount);
  if (has("closeDate") && cols.closeDate) pushAssign(setParts, params, cols.closeDate, opts.patch.closeDate || null);
  if (has("probability") && cols.probability) pushAssign(setParts, params, cols.probability, opts.patch.probability);
  if (has("owner") && cols.owner) pushAssign(setParts, params, cols.owner, opts.patch.owner || "");
  if (has("notes") && cols.notes) pushAssign(setParts, params, cols.notes, opts.patch.notes || "");
  if (has("lostReason") && cols.lostReason) pushAssign(setParts, params, cols.lostReason, opts.patch.lostReason || "");
  if (has("nextAction") && cols.nextAction) pushAssign(setParts, params, cols.nextAction, opts.patch.nextAction || "");
  if (has("nextActionDue") && cols.nextActionDue) pushAssign(setParts, params, cols.nextActionDue, opts.patch.nextActionDue || null);
  if (!setParts.length) {
    return getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: opportunityId, scope: opts.scope });
  }
  if (cols.updatedAt) setParts.push(ident(cols.updatedAt) + " = NOW()");
  params.push(opportunityId);
  const where = [ident(cols.id) + "::text = $" + params.length, tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params)];
  await queryRows(
    sql,
    `UPDATE public.crm_opportunities
     SET ${setParts.join(", ")}
     WHERE ${where.join(" AND ")}`,
    params
  );
  return getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: opportunityId, scope: opts.scope });
}

export async function createCrmOpportunity(opts: {
  tenantId: string;
  write: CrmOpportunityWrite;
  scope?: CrmBookScope | null;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<{ opportunity: CrmOpportunity; quotes: CrmQuote[]; source: Awaited<ReturnType<typeof inspectCrmOpportunityTables>> }> {
  const sql = getCrmSql() as any;
  const cols = await loadOpportunityColumns(sql);
  const actor = crmAuthenticatedActor({ userId: opts.actorId, username: opts.actorLabel });
  const stage = parseOpportunityStage(isRetiredQualifiedStage(opts.write.stage) ? "Quote" : opts.write.stage);
  const insertCols: string[] = [];
  const values: string[] = [];
  const params: unknown[] = [];
  const idExpr = idDefaultSql(cols.idDataType, cols.idHasDefault);
  if (idExpr) {
    insertCols.push(ident(cols.id));
    values.push(idExpr);
  }
  if (cols.tenantId) {
    insertCols.push(ident(cols.tenantId));
    params.push(opts.tenantId);
    values.push("$" + params.length);
  }
  if (cols.name) {
    insertCols.push(ident(cols.name));
    params.push(opts.write.name);
    values.push("$" + params.length);
  }
  insertCols.push(ident(cols.stage));
  params.push(stage);
  values.push("$" + params.length);
  if (cols.nteCustomerId && opts.write.nteCustomerId) {
    insertCols.push(ident(cols.nteCustomerId));
    params.push(opts.write.nteCustomerId);
    values.push("$" + params.length);
  }
  if (cols.contactId && opts.write.contactId) {
    insertCols.push(ident(cols.contactId));
    params.push(opts.write.contactId);
    values.push("$" + params.length);
  }
  if (cols.amount && opts.write.amount != null) {
    insertCols.push(ident(cols.amount));
    params.push(opts.write.amount);
    values.push("$" + params.length);
  }
  if (cols.closeDate && opts.write.closeDate) {
    insertCols.push(ident(cols.closeDate));
    params.push(opts.write.closeDate);
    values.push("$" + params.length);
  }
  if (cols.probability && opts.write.probability != null) {
    insertCols.push(ident(cols.probability));
    params.push(opts.write.probability);
    values.push("$" + params.length);
  }
  if (cols.owner) {
    const owner =
      textField(opts.write.owner) ||
      (opts.scope && opts.scope.salesmanKeys && opts.scope.salesmanKeys[0] ? opts.scope.salesmanKeys[0] : "");
    if (owner) {
      insertCols.push(ident(cols.owner));
      params.push(owner);
      values.push("$" + params.length);
    }
  }
  const actorWrites = crmRecordActorWrites(cols.available, {
    userId: actor.actorId,
    username: actor.actorLabel,
  });
  for (let i = 0; i < actorWrites.length; i++) {
    insertCols.push(ident(actorWrites[i].column));
    params.push(actorWrites[i].value);
    values.push("$" + params.length);
  }
  if (cols.notes && opts.write.notes) {
    insertCols.push(ident(cols.notes));
    params.push(opts.write.notes);
    values.push("$" + params.length);
  }
  if (cols.lostReason && opts.write.lostReason) {
    insertCols.push(ident(cols.lostReason));
    params.push(opts.write.lostReason);
    values.push("$" + params.length);
  }
  if (cols.nextAction && opts.write.nextAction) {
    insertCols.push(ident(cols.nextAction));
    params.push(opts.write.nextAction);
    values.push("$" + params.length);
  }
  if (cols.nextActionDue && opts.write.nextActionDue) {
    insertCols.push(ident(cols.nextActionDue));
    params.push(opts.write.nextActionDue);
    values.push("$" + params.length);
  }
  if (cols.createdAt) {
    insertCols.push(ident(cols.createdAt));
    values.push("NOW()");
  }
  if (cols.updatedAt) {
    insertCols.push(ident(cols.updatedAt));
    values.push("NOW()");
  }
  const rows = await queryRows(
    sql,
    `INSERT INTO public.crm_opportunities (${insertCols.join(", ")})
     VALUES (${values.join(", ")})
     RETURNING ${ident(cols.id)}::text AS id`,
    params
  );
  const id = rows.length ? textField(rows[0].id) : "";
  if (!id) throw new Error("Failed to create opportunity");
  const created = await getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: id, scope: opts.scope });
  if (!created) throw new Error("Created opportunity could not be loaded");
  return created;
}

export async function createCrmQuote(opts: {
  tenantId: string;
  companyTag?: string | null;
  write: CrmQuoteWrite;
  actorId?: string | null;
  actorLabel?: string | null;
}): Promise<CrmQuote> {
  const sql = getCrmSql() as any;
  const cols = await loadQuoteColumns(sql);
  const actor = crmAuthenticatedActor({ userId: opts.actorId, username: opts.actorLabel });
  const insertCols: string[] = [];
  const values: string[] = [];
  const params: unknown[] = [];
  const idExpr = idDefaultSql(cols.idDataType, cols.idHasDefault);
  if (idExpr) {
    insertCols.push(ident(cols.id));
    values.push(idExpr);
  }
  if (cols.tenantId) {
    insertCols.push(ident(cols.tenantId));
    params.push(opts.tenantId);
    values.push("$" + params.length);
  }
  if (cols.opportunityId) {
    insertCols.push(ident(cols.opportunityId));
    params.push(opts.write.opportunityId);
    values.push("$" + params.length);
  }
  if (cols.nteCustomerId && opts.write.nteCustomerId) {
    insertCols.push(ident(cols.nteCustomerId));
    params.push(opts.write.nteCustomerId);
    values.push("$" + params.length);
  }
  if (cols.quoteNumber && opts.write.quoteNumber) {
    insertCols.push(ident(cols.quoteNumber));
    params.push(opts.write.quoteNumber);
    values.push("$" + params.length);
  }
  if (cols.name && opts.write.name) {
    insertCols.push(ident(cols.name));
    params.push(opts.write.name);
    values.push("$" + params.length);
  }
  if (cols.amount && opts.write.amount != null) {
    insertCols.push(ident(cols.amount));
    params.push(opts.write.amount);
    values.push("$" + params.length);
  }
  if (cols.status) {
    insertCols.push(ident(cols.status));
    params.push(opts.write.status || "Open");
    values.push("$" + params.length);
  }
  if (cols.validUntil && opts.write.validUntil) {
    insertCols.push(ident(cols.validUntil));
    params.push(opts.write.validUntil);
    values.push("$" + params.length);
  }
  if (cols.notes && opts.write.notes) {
    insertCols.push(ident(cols.notes));
    params.push(opts.write.notes);
    values.push("$" + params.length);
  }
  const actorWrites = crmRecordActorWrites(cols.available, {
    userId: actor.actorId,
    username: actor.actorLabel,
  });
  for (let i = 0; i < actorWrites.length; i++) {
    insertCols.push(ident(actorWrites[i].column));
    params.push(actorWrites[i].value);
    values.push("$" + params.length);
  }
  if (cols.createdAt) {
    insertCols.push(ident(cols.createdAt));
    values.push("NOW()");
  }
  const rows = await queryRows(
    sql,
    `INSERT INTO public.crm_quotes (${insertCols.join(", ")})
     VALUES (${values.join(", ")})
     RETURNING ${ident(cols.id)}::text AS id`,
    params
  );
  const id = rows.length ? textField(rows[0].id) : "";
  if (!id) throw new Error("Failed to create quote");
  const created = await getCrmQuote({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    quoteId: id,
  });
  if (!created) throw new Error("Created quote could not be loaded");
  return created.quote;
}

export async function updateCrmQuote(opts: {
  tenantId: string;
  companyTag?: string | null;
  quoteId: string;
  patch: Partial<CrmQuoteWrite>;
  fields: string[];
  scope?: CrmBookScope | null;
}): Promise<CrmQuote | null> {
  const quoteId = textField(opts.quoteId);
  if (!quoteId) return null;
  const sql = getCrmSql() as any;
  const cols = await loadQuoteColumns(sql);
  const params: unknown[] = [];
  const setParts: string[] = [];
  const has = function (key: string) {
    return opts.fields.indexOf(key) >= 0;
  };
  if (has("quoteNumber") && cols.quoteNumber) pushAssign(setParts, params, cols.quoteNumber, opts.patch.quoteNumber || "");
  if (has("name") && cols.name) pushAssign(setParts, params, cols.name, opts.patch.name || "");
  if (has("amount") && cols.amount) pushAssign(setParts, params, cols.amount, opts.patch.amount);
  if (has("status") && cols.status) pushAssign(setParts, params, cols.status, opts.patch.status || "");
  if (has("validUntil") && cols.validUntil) pushAssign(setParts, params, cols.validUntil, opts.patch.validUntil || null);
  if (has("notes") && cols.notes) pushAssign(setParts, params, cols.notes, opts.patch.notes || "");
  if (has("nteCustomerId") && cols.nteCustomerId) pushAssign(setParts, params, cols.nteCustomerId, opts.patch.nteCustomerId || null);
  if (!setParts.length) {
    const existing = await getCrmQuote({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      quoteId: quoteId,
      scope: opts.scope,
    });
    return existing ? existing.quote : null;
  }
  params.push(quoteId);
  const where = [ident(cols.id) + "::text = $" + params.length, tenantWhere(cols.tenantId, crmTenantMatchers(opts.tenantId), params)];
  await queryRows(
    sql,
    `UPDATE public.crm_quotes
     SET ${setParts.join(", ")}
     WHERE ${where.join(" AND ")}`,
    params
  );
  const updated = await getCrmQuote({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    quoteId: quoteId,
    scope: opts.scope,
  });
  return updated ? updated.quote : null;
}
