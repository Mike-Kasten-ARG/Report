import { getSql } from "../db";
import { newId } from "../askSaved/ids";
import {
  collectionsSetupErrorMessage,
  collectionsTablesReadable,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
  wrapCollectionsDb,
} from "./dbAccess";
import {
  chasePauseScopeKey,
  effectivePauseChase,
  mapChasePauseRow,
  matchingChasePauseKeys,
  pauseChaseReason,
  type ChasePauseRow,
  type ChasePauseStatus,
} from "./chasePause";

export function chasePauseDbSetupError(e: any) {
  return collectionsSetupErrorMessage(
    e,
    "TODO(backend): create public.collection_chase_pauses as the database owner (see app/lib/collections/chase-pauses.sql), then GRANT SELECT/INSERT/UPDATE to the app role."
  );
}

export async function ensureChasePauseSchema() {
  const sql = getSql();
  if (
    await collectionsTablesReadable(async function () {
      await sql`SELECT 1 FROM public.collection_chase_pauses LIMIT 0`;
    }, chasePauseDbSetupError)
  ) {
    return;
  }
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_chase_pauses (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        company_tag text NOT NULL,
        scope_key text NOT NULL,
        customer_id text,
        invoice_id text,
        paused boolean NOT NULL DEFAULT true,
        reason text,
        paused_by text,
        paused_by_user_id text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (tenant_id, scope_key)
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_chase_pauses_tenant_customer_idx
      ON public.collection_chase_pauses (tenant_id, customer_id, updated_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_chase_pauses_tenant_invoice_idx
      ON public.collection_chase_pauses (tenant_id, invoice_id, updated_at DESC)
    `;
  } catch (e: any) {
    throw new Error(chasePauseDbSetupError(e));
  }
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

/** Best-effort: open PTP rows from Coder 5's collection_promises. Missing table → none. */
export async function listOpenPtps(opts: {
  tenantId: string;
  customerId?: string | null;
  invoiceId?: string | null;
}): Promise<{ openPtp: boolean; customerIds: string[]; invoiceIds: string[] }> {
  const empty = { openPtp: false, customerIds: [] as string[], invoiceIds: [] as string[] };
  const tenantId = text(opts.tenantId);
  if (!tenantId) return empty;
  const customerId = text(opts.customerId) || null;
  const invoiceId = text(opts.invoiceId) || null;
  try {
    const sql = getSql();
    const invoiceJson = JSON.stringify(invoiceId ? [invoiceId] : []);
    const rows = await sql`
      SELECT customer_id, invoice_num
      FROM public.collection_promises
      WHERE tenant_id = ${tenantId}::uuid
        AND status = 'open'
        AND follow_up_at >= (now() AT TIME ZONE 'America/New_York')::date
        AND (${customerId}::text IS NULL OR customer_id = ${customerId})
        AND (
          ${invoiceId}::text IS NULL
          OR invoice_num = ${invoiceId}
          OR invoice_ids @> ${invoiceJson}::jsonb
          OR (
            invoice_num IS NULL
            AND ${customerId}::text IS NOT NULL
            AND customer_id = ${customerId}
          )
        )
      LIMIT 50
    `;
    const customerIds: string[] = [];
    const invoiceIds: string[] = [];
    const seenC: Record<string, boolean> = {};
    const seenI: Record<string, boolean> = {};
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as { customer_id?: unknown; invoice_num?: unknown };
      const c = text(row.customer_id);
      const inv = text(row.invoice_num);
      if (c && !seenC[c]) {
        seenC[c] = true;
        customerIds.push(c);
      }
      if (inv && !seenI[inv]) {
        seenI[inv] = true;
        invoiceIds.push(inv);
      }
    }
    return { openPtp: rows.length > 0, customerIds: customerIds, invoiceIds: invoiceIds };
  } catch (e: any) {
    if (isCollectionsMissingRelation(e) || isCollectionsPermissionError(e)) return empty;
    return empty;
  }
}

export async function listChasePauses(opts: {
  tenantId: string;
  customerId?: string | null;
  invoiceId?: string | null;
  pausedOnly?: boolean;
  limit?: number;
}): Promise<ChasePauseRow[]> {
  const tenantId = text(opts.tenantId);
  if (!tenantId) return [];
  await ensureChasePauseSchema();
  const sql = getSql();
  const customerId = text(opts.customerId) || null;
  const invoiceId = text(opts.invoiceId) || null;
  const pausedOnly = opts.pausedOnly !== false;
  const limit = Math.min(500, Math.max(1, Number(opts.limit) || 200));
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      SELECT id, scope_key, customer_id, invoice_id, paused, reason, paused_by, paused_by_user_id, created_at, updated_at
      FROM public.collection_chase_pauses
      WHERE tenant_id = ${tenantId}::uuid
        AND (${customerId}::text IS NULL OR customer_id = ${customerId} OR (${invoiceId}::text IS NOT NULL AND invoice_id = ${invoiceId}))
        AND (${invoiceId}::text IS NULL OR invoice_id = ${invoiceId} OR invoice_id IS NULL)
        AND (${pausedOnly}::boolean IS NOT TRUE OR paused = true)
      ORDER BY updated_at DESC
      LIMIT ${limit}
    `;
    const out: ChasePauseRow[] = [];
    for (let i = 0; i < rows.length; i++) out.push(mapChasePauseRow(rows[i]));
    return out;
  }, chasePauseDbSetupError);
}

export async function resolveChasePause(opts: {
  tenantId: string;
  customerId?: string | null;
  invoiceId?: string | null;
}): Promise<ChasePauseStatus> {
  const customerId = text(opts.customerId) || null;
  const invoiceId = text(opts.invoiceId) || null;
  const keys = matchingChasePauseKeys(customerId, invoiceId);
  const rows = await listChasePauses({
    tenantId: opts.tenantId,
    customerId: customerId,
    invoiceId: invoiceId,
    pausedOnly: false,
    limit: 50,
  });
  const matching: ChasePauseRow[] = [];
  let paused = false;
  let reason: string | null = null;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (keys.length && keys.indexOf(row.scopeKey) < 0) continue;
    matching.push(row);
    if (row.paused) {
      paused = true;
      if (!reason) reason = row.reason;
    }
  }
  const ptp =
    customerId || invoiceId
      ? await listOpenPtps({ tenantId: opts.tenantId, customerId: customerId, invoiceId: invoiceId })
      : { openPtp: false, customerIds: [], invoiceIds: [] };
  return {
    pauseChase: effectivePauseChase({ paused: paused, openPtp: ptp.openPtp }),
    paused: paused,
    openPtp: ptp.openPtp,
    reason: pauseChaseReason({ paused: paused, openPtp: ptp.openPtp, reason: reason }),
    customerId: customerId,
    invoiceId: invoiceId,
    matching: matching,
  };
}

export async function upsertChasePause(opts: {
  tenantId: string;
  companyTag: string;
  customerId?: string | null;
  invoiceId?: string | null;
  paused: boolean;
  reason?: string | null;
  pausedBy?: string | null;
  pausedByUserId?: string | null;
}): Promise<ChasePauseRow> {
  const scopeKey = chasePauseScopeKey(opts.customerId, opts.invoiceId);
  if (!scopeKey) throw new Error("customerId or invoiceId is required");
  await ensureChasePauseSchema();
  const sql = getSql();
  const id = newId();
  const customerId = text(opts.customerId) || null;
  const invoiceId = text(opts.invoiceId) || null;
  const reason = text(opts.reason) || null;
  const pausedBy = text(opts.pausedBy) || null;
  const pausedByUserId = text(opts.pausedByUserId) || null;
  return wrapCollectionsDb(async function () {
    const rows = await sql`
      INSERT INTO public.collection_chase_pauses (
        id, tenant_id, company_tag, scope_key, customer_id, invoice_id, paused, reason,
        paused_by, paused_by_user_id, created_at, updated_at
      )
      VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${opts.companyTag},
        ${scopeKey},
        ${customerId},
        ${invoiceId},
        ${opts.paused},
        ${reason},
        ${pausedBy},
        ${pausedByUserId},
        now(),
        now()
      )
      ON CONFLICT (tenant_id, scope_key)
      DO UPDATE SET
        paused = EXCLUDED.paused,
        reason = EXCLUDED.reason,
        paused_by = EXCLUDED.paused_by,
        paused_by_user_id = EXCLUDED.paused_by_user_id,
        updated_at = now()
      RETURNING id, scope_key, customer_id, invoice_id, paused, reason, paused_by, paused_by_user_id, created_at, updated_at
    `;
    return mapChasePauseRow(rows[0]);
  }, chasePauseDbSetupError);
}
