/**
 * Path B persistence against existing public.crm_prospects on CRM_DATABASE_URL.
 * Hermes applied the table. Do not CREATE. Do not GRANT. Do not touch crm_opportunities.
 */

import { crmAuthenticatedActor, crmRecordActorWrites } from "../auth/crmRoles";
import { crmTenantMatchers } from "./accountsModel";
import { getCrmSql } from "./db";
import { requireCrmTable, wrapCrmDb } from "./schemaErrors";
import {
  CRM_PROSPECT_CREATED_EVENT_TYPE,
  writeProspectCreatedAuditEvent,
} from "./prospectAudit";
import {
  CRM_PROSPECT_STATUS_OPEN,
  CRM_PROSPECT_STORAGE,
  CRM_PROSPECTS_TABLE,
  emptyToNull,
  mapCrmProspectRow,
  prospectMatchesQuery,
  textField,
  type CrmProspect,
  type CrmProspectWrite,
} from "./prospectModel";

export { CRM_PROSPECT_CREATED_EVENT_TYPE };

export type { CrmProspect, CrmProspectWrite } from "./prospectModel";
export { CRM_PROSPECT_STORAGE, CRM_PROSPECTS_TABLE } from "./prospectModel";

type ProspectColumns = {
  id: string;
  tenantId: string;
  companyName: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: string | null;
  opportunityId: string | null;
  convertedNteCustomerId: string | null;
  createdBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  available: string[];
};

const COL = {
  id: ["id"],
  tenantId: ["tenant_id"],
  companyName: ["company_name"],
  contactName: ["contact_name"],
  email: ["email"],
  phone: ["phone"],
  notes: ["notes"],
  status: ["status"],
  opportunityId: ["opportunity_id"],
  convertedNteCustomerId: ["converted_nte_customer_id"],
  createdBy: ["created_by"],
  createdAt: ["created_at"],
  updatedAt: ["updated_at"],
};

let cachedCols: ProspectColumns | null = null;

function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error("Invalid crm_prospects column");
  }
  return '"' + name.replace(/"/g, '""') + '"';
}

function pickColumn(available: Set<string>, candidates: string[]): string | null {
  for (let i = 0; i < candidates.length; i++) {
    if (available.has(candidates[i])) return candidates[i];
  }
  return null;
}

function requireColumn(available: Set<string>, candidates: string[], label: string): string {
  const col = pickColumn(available, candidates);
  if (!col) {
    throw new Error("public.crm_prospects is missing " + label + " (tried " + candidates.join(", ") + ")");
  }
  return col;
}

async function queryRows(sql: any, text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const result = typeof sql.query === "function" ? await sql.query(text, params) : await sql(text, params);
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && Array.isArray(result.rows)) return result.rows as Record<string, unknown>[];
  return [];
}

function wrapDb<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCrmDb("public.crm_prospects", "SELECT, INSERT, UPDATE", fn);
}

async function loadProspectColumns(sql: any): Promise<ProspectColumns> {
  if (cachedCols) return cachedCols;
  const rows = await queryRows(
    sql,
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_prospects'
     ORDER BY ordinal_position`
  );
  const available = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const name = textField(rows[i].column_name);
    if (name) available.add(name);
  }
  if (!available.size) {
    await requireCrmTable(sql, "crm_prospects", "SELECT, INSERT, UPDATE");
    throw new Error("public.crm_prospects was not found on CRM_DATABASE_URL");
  }
  cachedCols = {
    id: requireColumn(available, COL.id, "id"),
    tenantId: requireColumn(available, COL.tenantId, "tenant_id"),
    companyName: requireColumn(available, COL.companyName, "company_name"),
    contactName: pickColumn(available, COL.contactName),
    email: pickColumn(available, COL.email),
    phone: pickColumn(available, COL.phone),
    notes: pickColumn(available, COL.notes),
    status: pickColumn(available, COL.status),
    opportunityId: pickColumn(available, COL.opportunityId),
    convertedNteCustomerId: pickColumn(available, COL.convertedNteCustomerId),
    createdBy: pickColumn(available, COL.createdBy),
    createdAt: pickColumn(available, COL.createdAt),
    updatedAt: pickColumn(available, COL.updatedAt),
    available: Array.from(available),
  };
  return cachedCols;
}

function sqlOrNull(col: string | null, asName: string): string {
  if (!col) return "NULL::text AS " + asName;
  return ident(col) + "::text AS " + asName;
}

function selectList(cols: ProspectColumns): string {
  return [
    ident(cols.id) + "::text AS id",
    ident(cols.tenantId) + "::text AS tenant_id",
    ident(cols.companyName) + "::text AS company_name",
    sqlOrNull(cols.contactName, "contact_name"),
    sqlOrNull(cols.email, "email"),
    sqlOrNull(cols.phone, "phone"),
    sqlOrNull(cols.notes, "notes"),
    sqlOrNull(cols.status, "status"),
    sqlOrNull(cols.opportunityId, "opportunity_id"),
    sqlOrNull(cols.convertedNteCustomerId, "converted_nte_customer_id"),
    sqlOrNull(cols.createdBy, "created_by"),
    sqlOrNull(cols.createdAt, "created_at"),
    sqlOrNull(cols.updatedAt, "updated_at"),
  ].join(",\n        ");
}

function tenantWhere(cols: ProspectColumns, matchers: string[], params: unknown[]): string {
  if (!matchers.length) throw new Error("Select a tenant");
  const placeholders: string[] = [];
  for (let i = 0; i < matchers.length; i++) {
    params.push(matchers[i]);
    placeholders.push("$" + params.length);
  }
  return "TRIM(" + ident(cols.tenantId) + "::text) IN (" + placeholders.join(", ") + ")";
}

function newId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
}

function sourceMeta() {
  return {
    env: "CRM_DATABASE_URL" as const,
    table: CRM_PROSPECTS_TABLE,
    storage: CRM_PROSPECT_STORAGE,
  };
}

export async function listCrmProspects(opts: { tenantId: string; q?: string | null; limit?: number }): Promise<{
  prospects: CrmProspect[];
  storage: typeof CRM_PROSPECT_STORAGE;
  source: ReturnType<typeof sourceMeta>;
}> {
  return wrapDb(async function () {
    const sql = getCrmSql() as any;
    const cols = await loadProspectColumns(sql);
    const params: unknown[] = [];
    const where = [tenantWhere(cols, crmTenantMatchers(opts.tenantId), params)];
    const limit =
      Number.isFinite(opts.limit) && (opts.limit as number) > 0 ? Math.min(Math.floor(opts.limit as number), 500) : 200;
    params.push(limit);
    const order = cols.createdAt ? ident(cols.createdAt) + " DESC NULLS LAST, " : "";
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_PROSPECTS_TABLE}
       WHERE ${where.join(" AND ")}
       ORDER BY ${order}${ident(cols.id)} DESC
       LIMIT $${params.length}`,
      params
    );
    let prospects: CrmProspect[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = mapCrmProspectRow(rows[i]);
      if (mapped) prospects.push(mapped);
    }
    const q = textField(opts.q);
    if (q) {
      prospects = prospects.filter(function (row) {
        return prospectMatchesQuery(row, q);
      });
    }
    return {
      prospects: prospects,
      storage: CRM_PROSPECT_STORAGE,
      source: sourceMeta(),
    };
  });
}

export async function getCrmProspect(opts: { tenantId: string; prospectId: string }): Promise<{
  prospect: CrmProspect;
  storage: typeof CRM_PROSPECT_STORAGE;
  source: ReturnType<typeof sourceMeta>;
} | null> {
  const prospectId = textField(opts.prospectId);
  if (!prospectId) return null;
  return wrapDb(async function () {
    const sql = getCrmSql() as any;
    const cols = await loadProspectColumns(sql);
    const params: unknown[] = [prospectId];
    const where = [ident(cols.id) + "::text = $1", tenantWhere(cols, crmTenantMatchers(opts.tenantId), params)];
    const rows = await queryRows(
      sql,
      `SELECT ${selectList(cols)}
       FROM ${CRM_PROSPECTS_TABLE}
       WHERE ${where.join(" AND ")}
       LIMIT 1`,
      params
    );
    const prospect = rows.length ? mapCrmProspectRow(rows[0]) : null;
    if (!prospect) return null;
    return {
      prospect: prospect,
      storage: CRM_PROSPECT_STORAGE,
      source: sourceMeta(),
    };
  });
}

export async function createCrmProspect(opts: {
  tenantId: string;
  createdBy?: string | null;
  actorId?: string | null;
  actorLabel?: string | null;
  write: CrmProspectWrite;
}): Promise<{
  prospect: CrmProspect;
  storage: typeof CRM_PROSPECT_STORAGE;
  source: ReturnType<typeof sourceMeta>;
}> {
  const companyName = textField(opts.write.companyName);
  if (!companyName) throw new Error("company/account name is required");
  const created = await wrapDb(async function () {
    const sql = getCrmSql() as any;
    const cols = await loadProspectColumns(sql);
    const names: string[] = [ident(cols.id), ident(cols.tenantId), ident(cols.companyName)];
    const values: unknown[] = [newId(), opts.tenantId, companyName];
    if (cols.contactName) {
      names.push(ident(cols.contactName));
      values.push(emptyToNull(opts.write.contactName));
    }
    if (cols.email) {
      names.push(ident(cols.email));
      values.push(emptyToNull(opts.write.email));
    }
    if (cols.phone) {
      names.push(ident(cols.phone));
      values.push(emptyToNull(opts.write.phone));
    }
    if (cols.notes) {
      names.push(ident(cols.notes));
      values.push(emptyToNull(opts.write.notes));
    }
    if (cols.status) {
      names.push(ident(cols.status));
      values.push(CRM_PROSPECT_STATUS_OPEN);
    }
    const actor = crmAuthenticatedActor({
      userId: opts.actorId,
      username: opts.actorLabel || opts.createdBy,
    });
    const actorWrites = crmRecordActorWrites(cols.available, actor);
    for (let i = 0; i < actorWrites.length; i++) {
      names.push(ident(actorWrites[i].column));
      values.push(actorWrites[i].value);
    }
    if (cols.createdAt) {
      names.push(ident(cols.createdAt));
      values.push(new Date().toISOString());
    }
    if (cols.updatedAt) {
      names.push(ident(cols.updatedAt));
      values.push(new Date().toISOString());
    }
    const placeholders: string[] = [];
    for (let i = 0; i < values.length; i++) placeholders.push("$" + (i + 1));
    const rows = await queryRows(
      sql,
      `INSERT INTO ${CRM_PROSPECTS_TABLE} (${names.join(", ")})
       VALUES (${placeholders.join(", ")})
       RETURNING ${selectList(cols)}`,
      values
    );
    const prospect = mapCrmProspectRow(rows[0]);
    if (!prospect) throw new Error("Failed to create prospect");
    return {
      prospect: prospect,
      storage: CRM_PROSPECT_STORAGE,
      source: sourceMeta(),
    };
  });
  const actor = crmAuthenticatedActor({
    userId: opts.actorId,
    username: opts.actorLabel || opts.createdBy,
  });
  await writeProspectCreatedAuditEvent({
    tenantId: opts.tenantId,
    actorId: actor.actorId,
    actorLabel: actor.actorLabel,
    entityId: created.prospect.id,
    companyName: created.prospect.companyName,
    entityHref: created.prospect.href,
    summary: "Created prospect " + created.prospect.companyName,
    metadata: {
      eventType: CRM_PROSPECT_CREATED_EVENT_TYPE,
      prospectId: created.prospect.id,
      companyName: created.prospect.companyName,
      contactName: created.prospect.contactName,
    },
  });
  return created;
}
