/**
 * Thin call site for + Contact create → public.crm_audit_events.
 * Coder 2 owns /crm/audit list + GET and the shared writeCrmAuditEvent helper.
 * Create must succeed even if this insert fails.
 */

import { crmContactDetailHref } from "./routes";
import type { CrmContact } from "./contacts";
import { quoteIdent } from "./contactsSource";

type NeonSql = ((query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) & {
  query?: (query: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
};

export const CRM_CONTACT_CREATED_EVENT = "contact.created";

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function normalizeIdent(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function execSql(sql: NeonSql, query: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  if (typeof sql.query === "function") {
    return sql.query(query, params);
  }
  return sql(query, params);
}

function pickColumn(byNorm: Record<string, string>, aliases: string[]): string | null {
  for (let i = 0; i < aliases.length; i++) {
    const hit = byNorm[normalizeIdent(aliases[i])];
    if (hit) return hit;
  }
  return null;
}

/**
 * Best-effort insert. Never throws to the create path.
 * Switch this call site to writeCrmAuditEvent once Coder 2 lands that helper.
 */
export async function writeContactCreatedAudit(opts: {
  sql: NeonSql;
  tenantId?: string | null;
  actorId?: string | null;
  actorLabel?: string | null;
  contact: CrmContact;
}): Promise<void> {
  try {
    const cols = await execSql(
      opts.sql,
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'crm_audit_events'
       ORDER BY ordinal_position`
    );
    if (!cols.length) return;
    const byNorm: Record<string, string> = {};
    for (let i = 0; i < cols.length; i++) {
      const name = text(cols[i].column_name);
      if (!name) continue;
      const key = normalizeIdent(name);
      if (key && !byNorm[key]) byNorm[key] = name;
    }
    const tenantCol = pickColumn(byNorm, ["tenant_id"]);
    const actorIdCol = pickColumn(byNorm, ["actor_id", "actor_user_id", "user_id"]);
    const actorLabelCol = pickColumn(byNorm, ["actor_label", "actor_username", "actor", "username"]);
    const eventCol = pickColumn(byNorm, ["event_type", "action"]);
    const entityTypeCol = pickColumn(byNorm, ["entity_type"]);
    const entityIdCol = pickColumn(byNorm, ["entity_id"]);
    const hrefCol = pickColumn(byNorm, ["entity_href", "href"]);
    const summaryCol = pickColumn(byNorm, ["summary"]);
    const metadataCol = pickColumn(byNorm, ["metadata", "payload", "details"]);
    if (!eventCol) return;

    const contact = opts.contact;
    const name = text(contact.name) || "contact";
    const account = text(contact.accountName) || text(contact.nteCustomerId);
    const summary = account ? "Created contact " + name + " on " + account : "Created contact " + name;
    const href = crmContactDetailHref(contact.id);
    const metadata = {
      contactId: contact.id,
      nteCustomerId: contact.nteCustomerId,
      name: contact.name,
      accountName: contact.accountName,
    };

    const insertCols: string[] = [];
    const values: string[] = [];
    const params: unknown[] = [];

    const add = function (col: string | null, value: unknown, cast?: string) {
      if (!col) return;
      insertCols.push(quoteIdent(col));
      params.push(value);
      values.push("$" + params.length + (cast ? cast : ""));
    };

    add(tenantCol, text(opts.tenantId) || null);
    add(actorIdCol, text(opts.actorId) || null);
    add(actorLabelCol, text(opts.actorLabel) || text(opts.actorId) || null);
    add(eventCol, CRM_CONTACT_CREATED_EVENT);
    add(entityTypeCol, "contact");
    add(entityIdCol, contact.id);
    add(hrefCol, href);
    add(summaryCol, summary);
    if (metadataCol) {
      add(metadataCol, JSON.stringify(metadata), "::jsonb");
    }

    const createdCol = pickColumn(byNorm, ["created_at", "createdon"]);
    if (createdCol) {
      insertCols.push(quoteIdent(createdCol));
      values.push("NOW()");
    }

    if (!insertCols.length) return;
    await execSql(
      opts.sql,
      "INSERT INTO public.crm_audit_events (" + insertCols.join(", ") + ") VALUES (" + values.join(", ") + ")",
      params
    );
  } catch (e) {
    console.error("crm_audit_events contact.created write skipped", e);
  }
}
