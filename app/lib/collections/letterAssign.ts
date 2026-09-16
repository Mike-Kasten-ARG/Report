import { getSql } from "../db";
import { newId } from "../askSaved/ids";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  wrapCollectionsDb,
} from "./dbAccess";
import {
  mapLetterHistoryRow,
  parseLetterHistoryAction,
  type LetterHistoryAction,
  type LetterHistoryEvent,
  type LetterHistoryFilters,
} from "./letterHistory";
import type { CollectionLetterType } from "./letterTypes";
import { listLetterTypeMasters } from "./letterTypeStore";

export function letterAssignDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_letter_assignments as the database owner (see app/lib/collections/letter-assignments.sql), then GRANT SELECT/INSERT to the app role."
  );
}

export async function ensureLetterAssignSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT 1 FROM public.collection_letter_assignments LIMIT 0`;
    }, letterAssignDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_letter_assignments (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        company_tag text NOT NULL,
        letter_type_id text NOT NULL,
        customer_id text,
        invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        assigned_by text,
        assigned_by_user_id text,
        action text NOT NULL DEFAULT 'assign',
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`ALTER TABLE public.collection_letter_assignments ADD COLUMN IF NOT EXISTS assigned_by_user_id text`;
    await sql`ALTER TABLE public.collection_letter_assignments ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'assign'`;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_created_idx
      ON public.collection_letter_assignments (tenant_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_assignments_tenant_customer_idx
      ON public.collection_letter_assignments (tenant_id, customer_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_assignments_invoice_ids_gin
      ON public.collection_letter_assignments USING gin (invoice_ids)
    `;
  } catch (e: any) {
    throw new Error(letterAssignDbSetupError(e));
  }
}

export async function saveLetterAssignment(opts: {
  tenantId: string;
  companyTag: string;
  letterType: CollectionLetterType;
  invoiceIds: string[];
  customerId?: string | null;
  assignedBy?: string | null;
  assignedByUserId?: string | null;
  action?: LetterHistoryAction | string | null;
}): Promise<{ assignmentId: string; action: LetterHistoryAction }> {
  const assignmentId = newId();
  await ensureLetterAssignSchema();
  const sql = getSql();
  const customerId = String(opts.customerId || "").trim() || null;
  const assignedBy = String(opts.assignedBy || "").trim() || null;
  const assignedByUserId = String(opts.assignedByUserId || "").trim() || null;
  const action = parseLetterHistoryAction(opts.action) || "assign";
  const invoiceJson = JSON.stringify(opts.invoiceIds || []);
  return wrapCollectionsDb(async function () {
    await sql`
      INSERT INTO public.collection_letter_assignments (
        id, tenant_id, company_tag, letter_type_id, customer_id, invoice_ids,
        assigned_by, assigned_by_user_id, action, created_at
      )
      VALUES (
        ${assignmentId}::uuid,
        ${opts.tenantId}::uuid,
        ${opts.companyTag},
        ${opts.letterType.id},
        ${customerId},
        ${invoiceJson}::jsonb,
        ${assignedBy},
        ${assignedByUserId},
        ${action},
        now()
      )
    `;
    return { assignmentId: assignmentId, action: action };
  }, letterAssignDbSetupError);
}

export async function listLetterHistory(opts: {
  tenantId: string;
  filters?: LetterHistoryFilters;
}): Promise<LetterHistoryEvent[]> {
  const tenantId = String(opts.tenantId || "").trim();
  if (!tenantId) return [];
  await ensureLetterAssignSchema();
  const sql = getSql();
  const filters = opts.filters;
  const customerId = filters && filters.customerId ? filters.customerId : null;
  const invoiceId = filters && filters.invoiceId ? filters.invoiceId : null;
  const letterTypeId = filters && filters.letterTypeId ? filters.letterTypeId : null;
  const action = filters && filters.action ? filters.action : null;
  const from = filters && filters.from ? filters.from : null;
  const to = filters && filters.to ? filters.to : null;
  const limit = filters && filters.limit ? filters.limit : 100;
  const invoiceJson = invoiceId ? JSON.stringify([invoiceId]) : null;
  let catalog: CollectionLetterType[] = [];
  try {
    catalog = await listLetterTypeMasters();
  } catch {
    catalog = [];
  }
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      SELECT id, letter_type_id, customer_id, invoice_ids, assigned_by, assigned_by_user_id, action, created_at
      FROM public.collection_letter_assignments
      WHERE tenant_id = ${tenantId}::uuid
        AND (${customerId}::text IS NULL OR customer_id = ${customerId})
        AND (${invoiceJson}::jsonb IS NULL OR invoice_ids @> ${invoiceJson}::jsonb)
        AND (${letterTypeId}::text IS NULL OR letter_type_id = ${letterTypeId})
        AND (${action}::text IS NULL OR action = ${action})
        AND (${from}::date IS NULL OR created_at >= ${from}::date)
        AND (${to}::date IS NULL OR created_at < (${to}::date + interval '1 day'))
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    const out: LetterHistoryEvent[] = [];
    for (let i = 0; i < rows.length; i++) {
      out.push(mapLetterHistoryRow(rows[i], catalog));
    }
    return out;
  }, letterAssignDbSetupError);
}
