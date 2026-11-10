/**
 * Durable Collections letter send ledger — recipient, message, status, bounce.
 * App table public.collection_letter_sends. No nte_* ALTER.
 * Reads (and mock bounce updates) only — bulk letter send is gone.
 */

import { getSql } from "../db";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  wrapCollectionsDb,
} from "./dbAccess";
import { type CollectionLetterType } from "./letterTypes";
import { listLetterTypeMasters } from "./letterTypeStore";
import { type LetterSendEvent } from "./letterSendSafeguards";
import { mapLetterSendRow, parseLetterSendQuery, type LetterSendFilters } from "./letterSendModel";

export type { LetterSendEvent, LetterSendFilters };
export { mapLetterSendRow, parseLetterSendQuery };

export function letterSendDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_letter_sends as the database owner (see app/lib/collections/letter-sends.sql), then GRANT SELECT/INSERT/UPDATE to the app role."
  );
}

export async function ensureLetterSendSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT 1 FROM public.collection_letter_sends LIMIT 0`;
    }, letterSendDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_letter_sends (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        company_tag text NOT NULL,
        letter_type_id text NOT NULL,
        customer_id text NOT NULL,
        customer_name text,
        invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        invoice_fingerprint text NOT NULL,
        recipient_email text,
        email_status text,
        email_source text,
        subject text,
        filename text,
        message_text text,
        send_mode text NOT NULL DEFAULT 'mock',
        status text NOT NULL,
        skip_reason text,
        error text,
        provider text NOT NULL DEFAULT 'none',
        provider_message_id text,
        duplicate_of text,
        created_by text,
        created_by_user_id text,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_created_idx
      ON public.collection_letter_sends (tenant_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_sends_tenant_customer_idx
      ON public.collection_letter_sends (tenant_id, customer_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_sends_dup_idx
      ON public.collection_letter_sends (tenant_id, letter_type_id, customer_id, invoice_fingerprint, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_letter_sends_invoice_ids_gin
      ON public.collection_letter_sends USING gin (invoice_ids)
    `;
  } catch (e: any) {
    throw new Error(letterSendDbSetupError(e));
  }
}

export async function listLetterSends(opts: {
  tenantId: string;
  filters?: LetterSendFilters;
}): Promise<LetterSendEvent[]> {
  const tenantId = String(opts.tenantId || "").trim();
  if (!tenantId) return [];
  await ensureLetterSendSchema();
  const sql = getSql();
  const filters = opts.filters;
  const customerId = filters && filters.customerId ? filters.customerId : null;
  const invoiceId = filters && filters.invoiceId ? filters.invoiceId : null;
  const letterTypeId = filters && filters.letterTypeId ? filters.letterTypeId : null;
  const status = filters && filters.status ? filters.status : null;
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
      SELECT id, letter_type_id, customer_id, customer_name, invoice_ids, invoice_fingerprint,
             recipient_email, email_status, email_source, subject, filename, message_text,
             send_mode, status, skip_reason, error, provider, provider_message_id, duplicate_of,
             created_by, created_by_user_id, created_at
      FROM public.collection_letter_sends
      WHERE tenant_id = ${tenantId}::uuid
        AND (${customerId}::text IS NULL OR customer_id = ${customerId})
        AND (${invoiceJson}::jsonb IS NULL OR invoice_ids @> ${invoiceJson}::jsonb)
        AND (${letterTypeId}::text IS NULL OR letter_type_id = ${letterTypeId})
        AND (${status}::text IS NULL OR status = ${status})
        AND (${from}::date IS NULL OR created_at >= ${from}::date)
        AND (${to}::date IS NULL OR created_at < (${to}::date + interval '1 day'))
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    const out: LetterSendEvent[] = [];
    for (let i = 0; i < rows.length; i++) out.push(mapLetterSendRow(rows[i], catalog));
    return out;
  }, letterSendDbSetupError);
}

export async function markLetterSendBounced(opts: {
  tenantId: string;
  sendId: string;
  provider?: string | null;
  error?: string | null;
}): Promise<LetterSendEvent | null> {
  const tenantId = String(opts.tenantId || "").trim();
  const sendId = String(opts.sendId || "").trim();
  if (!tenantId || !sendId) return null;
  await ensureLetterSendSchema();
  const sql = getSql();
  const provider = String(opts.provider || "").trim().toLowerCase();
  if (provider && provider !== "mock" && provider !== "none") {
    throw new Error("Bounce updates accept only the mock provider. Live webhooks are not wired.");
  }
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      UPDATE public.collection_letter_sends
      SET status = 'bounced',
          error = COALESCE(${String(opts.error || "").trim() || null}, error)
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${sendId}::uuid
        AND provider IN ('mock', 'none')
      RETURNING id, letter_type_id, customer_id, customer_name, invoice_ids, invoice_fingerprint,
                recipient_email, email_status, email_source, subject, filename, message_text,
                send_mode, status, skip_reason, error, provider, provider_message_id, duplicate_of,
                created_by, created_by_user_id, created_at
    `;
    if (!rows.length) return null;
    return mapLetterSendRow(rows[0]);
  }, letterSendDbSetupError);
}
