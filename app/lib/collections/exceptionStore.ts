import { getSql } from "../db";
import {
  isCollectionsMissingColumn,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
  wrapCollectionsDb,
} from "./dbAccess";
import {
  exceptionExcludesFromAging,
  exceptionExcludesFromChase,
  exceptionInvoiceIds,
  exceptionInvoiceIdsFromDb,
  isActiveExceptionStatus,
  parseExceptionStatus,
  parseExceptionStatusFilter,
  parseExceptionType,
  requireExceptionType,
} from "./exceptionModel";
import {
  emptyExceptionSummary,
  emptyExceptionWorkflowCaps,
  exceptionHistoryBody,
  parseExceptionNotes,
  requireExceptionAmount,
  requireExceptionReason,
  resolvedTimestampNeeded,
  shouldCacheExceptionWorkflowCaps,
  shouldClearResolvedAt,
  summarizeExceptionsByCustomer,
  type ExceptionCustomerSummary,
  type ExceptionWorkflowCaps,
} from "./exceptionWorkflow";
import { exceptionsDbSetupError } from "./exceptionsSchema";
import { isUuid, newId } from "./ids";
import type { CollectionException } from "./types";

export type { CollectionException };

export type ExceptionListFilters = {
  customerId?: string | null;
  customerIds?: string[] | null;
  invoiceNum?: string | null;
  exceptionType?: string | null;
  status?: string | null;
  active?: boolean;
  limit?: number;
};

function relPresent(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function text(value: unknown, fallback = ""): string {
  const out = String(value == null ? "" : value).trim();
  return out || fallback;
}

function iso(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  const d = new Date(String(value || ""));
  if (!isNaN(d.getTime())) return d.toISOString();
  return new Date().toISOString();
}

function optionalIso(value: unknown): string | null {
  if (value == null || value === "") return null;
  return iso(value);
}

function requireCustomerId(value: unknown): string {
  const id = text(value).slice(0, 80);
  if (!id) throw new Error("customerId is required");
  return id;
}

function optionalInvoice(value: unknown): string | null {
  const id = text(value).slice(0, 80);
  return id || null;
}

let cachedExceptionCaps: ExceptionWorkflowCaps | null = null;
let cachedExceptionTable = false;

export function resetExceptionWorkflowCapsForTests() {
  cachedExceptionCaps = null;
  cachedExceptionTable = false;
}

async function loadExceptionWorkflowCaps(): Promise<ExceptionWorkflowCaps> {
  if (shouldCacheExceptionWorkflowCaps(cachedExceptionCaps)) return cachedExceptionCaps as ExceptionWorkflowCaps;
  const sql = getSql();
  const caps: ExceptionWorkflowCaps = emptyExceptionWorkflowCaps();
  try {
    await sql`SELECT notes FROM public.collection_exceptions LIMIT 0`;
    caps.notes = true;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e) && !isCollectionsMissingRelation(e) && !isCollectionsPermissionError(e)) {
      throw e;
    }
  }
  try {
    await sql`SELECT amount FROM public.collection_exceptions LIMIT 0`;
    caps.amount = true;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e) && !isCollectionsMissingRelation(e) && !isCollectionsPermissionError(e)) {
      throw e;
    }
  }
  try {
    await sql`SELECT resolved_at, resolved_by FROM public.collection_exceptions LIMIT 0`;
    caps.resolvedAt = true;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e) && !isCollectionsMissingRelation(e) && !isCollectionsPermissionError(e)) {
      throw e;
    }
  }
  cachedExceptionCaps = shouldCacheExceptionWorkflowCaps(caps) ? caps : null;
  return caps;
}

export async function getExceptionWorkflowCaps(): Promise<ExceptionWorkflowCaps> {
  try {
    const present = await ensureExceptionsSchema();
    if (!present) return emptyExceptionWorkflowCaps();
    return await loadExceptionWorkflowCaps();
  } catch {
    return emptyExceptionWorkflowCaps();
  }
}

export async function exceptionsTableAvailable(): Promise<boolean> {
  try {
    return await ensureExceptionsSchema();
  } catch {
    return false;
  }
}

/**
 * Probe-before-CREATE. If collection_exceptions already exists, never CREATE.
 * Missing required columns → owner ALTER TODO. Optional columns degrade.
 * App CREATE omits REFERENCES public.tenants(id): authenticator has SELECT on
 * tenants but not REFERENCES, so a FK here fails CREATE and the drawer shows
 * "not installed". Owner-setup.sql still adds the FK when run as neondb_owner.
 */
export async function ensureExceptionsSchema(): Promise<boolean> {
  const sql = getSql();
  let hasTable = false;
  try {
    const rows = await sql`
      SELECT
        (
          to_regclass('public.collection_exceptions') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'collection_exceptions'
          )
        ) AS exceptions
    `;
    const row = (rows && rows[0] ? rows[0] : {}) as { exceptions?: unknown };
    hasTable = relPresent(row.exceptions);
  } catch (probeErr: unknown) {
    if (isCollectionsPermissionError(probeErr) && !isCollectionsMissingRelation(probeErr)) {
      throw new Error(exceptionsDbSetupError(probeErr));
    }
    throw probeErr;
  }

  if (hasTable) {
    try {
      await sql`SELECT invoice_ids, exception_type, status, reason FROM public.collection_exceptions LIMIT 0`;
    } catch (e: unknown) {
      if (isCollectionsMissingColumn(e) || isCollectionsPermissionError(e) || isCollectionsMissingRelation(e)) {
        throw new Error(exceptionsDbSetupError(e));
      }
      throw e;
    }
    await loadExceptionWorkflowCaps();
    cachedExceptionTable = true;
    return true;
  }

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS public.collection_exceptions (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        customer_id text NOT NULL,
        customer_name text NOT NULL DEFAULT '',
        invoice_num text,
        invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        exception_type text NOT NULL,
        status text NOT NULL DEFAULT 'open',
        reason text NOT NULL DEFAULT '',
        notes text NOT NULL DEFAULT '',
        amount numeric,
        created_by text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        resolved_by text
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_exceptions_tenant_customer_idx
      ON public.collection_exceptions (tenant_id, customer_id, created_at DESC)
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS collection_exceptions_tenant_status_idx
      ON public.collection_exceptions (tenant_id, status, updated_at DESC)
    `;
  } catch (e: unknown) {
    if (isCollectionsPermissionError(e) || isCollectionsMissingRelation(e)) {
      cachedExceptionTable = false;
      return false;
    }
    throw new Error(exceptionsDbSetupError(e));
  }
  cachedExceptionCaps = { notes: true, amount: true, resolvedAt: true };
  cachedExceptionTable = true;
  return true;
}

function wrapDb<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCollectionsDb(fn, exceptionsDbSetupError);
}

function rowToException(row: any, caps?: ExceptionWorkflowCaps): CollectionException {
  const invoiceIds = exceptionInvoiceIdsFromDb(row.invoice_ids, row.invoice_num);
  const status = parseExceptionStatus(row.status);
  const type = parseExceptionType(row.exception_type) || "invoice_dispute";
  const hasNotes = !caps || caps.notes;
  const hasAmount = !caps || caps.amount;
  const hasResolved = !caps || caps.resolvedAt;
  const amount = hasAmount && row.amount != null && row.amount !== "" ? Number(row.amount) : null;
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    customerId: text(row.customer_id, "Unknown"),
    customerName: text(row.customer_name, text(row.customer_id, "Unknown")),
    invoiceNum: invoiceIds[0] || optionalInvoice(row.invoice_num),
    invoiceIds: invoiceIds,
    exceptionType: type,
    status: status,
    reason: String(row.reason || ""),
    notes: hasNotes ? String(row.notes || "") : "",
    amount: Number.isFinite(amount as number) ? (amount as number) : null,
    excludeFromAging: exceptionExcludesFromAging(status),
    excludeFromChase: exceptionExcludesFromChase(status),
    createdBy: text(row.created_by) || null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    resolvedAt: hasResolved ? optionalIso(row.resolved_at) : null,
    resolvedBy: hasResolved ? text(row.resolved_by) || null : null,
  };
}

async function writeExceptionHistoryNote(opts: {
  tenantId: string;
  createdBy?: string | null;
  customerId: string;
  customerName: string;
  invoiceNum?: string | null;
  invoiceIds?: string[];
  body: string;
}) {
  try {
    const sql = getSql();
    const invoiceIds = exceptionInvoiceIds(opts.invoiceIds, opts.invoiceNum);
    const invoiceNum = invoiceIds[0] || optionalInvoice(opts.invoiceNum);
    await sql`
      INSERT INTO public.collection_notes (
        id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, note_type, promise_id, body, created_by, created_at
      ) VALUES (
        ${newId()}::uuid,
        ${opts.tenantId}::uuid,
        ${opts.customerId},
        ${opts.customerName},
        ${invoiceNum},
        ${JSON.stringify(invoiceIds)}::jsonb,
        ${"exception_note"},
        ${null}::uuid,
        ${opts.body},
        ${text(opts.createdBy).slice(0, 80) || null},
        now()
      )
    `;
  } catch {
    // History is best-effort; the exception row is the source of truth.
  }
}

export async function listExceptions(tenantId: string, filters: ExceptionListFilters = {}): Promise<CollectionException[]> {
  if (!isUuid(tenantId)) throw new Error("Select a tenant");
  const present = await ensureExceptionsSchema();
  if (!present) return [];
  const sql = getSql();
  const customerId = text(filters.customerId) || null;
  const requested: string[] = [];
  const seen: Record<string, boolean> = {};
  function addId(value: unknown) {
    const id = text(value);
    if (!id || seen[id]) return;
    seen[id] = true;
    requested.push(id);
  }
  const extra = Array.isArray(filters.customerIds) ? filters.customerIds : [];
  for (let i = 0; i < extra.length; i++) addId(extra[i]);
  const invoiceNum = text(filters.invoiceNum) || null;
  const invoiceJson = JSON.stringify(invoiceNum ? [invoiceNum] : []);
  const type = parseExceptionType(filters.exceptionType);
  const statusFilter = parseExceptionStatusFilter(filters.status);
  const activeOnly = filters.active === true || statusFilter === "active";
  const status = statusFilter && statusFilter !== "active" ? statusFilter : null;
  const limit = Math.min(5000, Math.max(1, Number(filters.limit) || 200));
  const caps = await loadExceptionWorkflowCaps();
  return wrapDb(async function () {
    let rows;
    try {
      rows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, notes, amount, created_by, created_at, updated_at, resolved_at, resolved_by
        FROM public.collection_exceptions
        WHERE tenant_id = ${tenantId}::uuid
          AND (${customerId}::text IS NULL OR customer_id = ${customerId})
          AND (
            ${invoiceNum}::text IS NULL
            OR invoice_num = ${invoiceNum}
            OR invoice_ids @> ${invoiceJson}::jsonb
          )
          AND (${type}::text IS NULL OR exception_type = ${type})
          AND (${status}::text IS NULL OR status = ${status})
          AND (
            ${activeOnly}::boolean IS NOT TRUE
            OR status IN ('open', 'in_review')
          )
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ${limit}
      `;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedExceptionCaps = emptyExceptionWorkflowCaps();
      rows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, created_by, created_at, updated_at
        FROM public.collection_exceptions
        WHERE tenant_id = ${tenantId}::uuid
          AND (${customerId}::text IS NULL OR customer_id = ${customerId})
          AND (
            ${invoiceNum}::text IS NULL
            OR invoice_num = ${invoiceNum}
            OR invoice_ids @> ${invoiceJson}::jsonb
          )
          AND (${type}::text IS NULL OR exception_type = ${type})
          AND (${status}::text IS NULL OR status = ${status})
          AND (
            ${activeOnly}::boolean IS NOT TRUE
            OR status IN ('open', 'in_review')
          )
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ${limit}
      `;
    }
    const out: CollectionException[] = [];
    for (let i = 0; i < rows.length; i++) {
      const mapped = rowToException(rows[i], cachedExceptionCaps || caps);
      if (requested.length && !seen[mapped.customerId]) continue;
      out.push(mapped);
    }
    return out;
  });
}

export async function createException(opts: {
  tenantId: string;
  createdBy?: string | null;
  customerId: unknown;
  customerName?: unknown;
  invoiceNum?: unknown;
  invoiceIds?: unknown;
  exceptionType: unknown;
  status?: unknown;
  reason: unknown;
  notes?: unknown;
  amount?: unknown;
}): Promise<CollectionException> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const present = await ensureExceptionsSchema();
  if (!present) throw new Error(exceptionsDbSetupError(new Error('relation "collection_exceptions" does not exist')));
  const customerId = requireCustomerId(opts.customerId);
  const customerName = text(opts.customerName, customerId).slice(0, 200);
  const invoiceIds = exceptionInvoiceIds(opts.invoiceIds, opts.invoiceNum);
  const invoiceNum = invoiceIds[0] || optionalInvoice(opts.invoiceNum);
  const exceptionType = requireExceptionType(opts.exceptionType);
  const status = parseExceptionStatus(opts.status, "open");
  const reason = requireExceptionReason(opts.reason);
  const notes = parseExceptionNotes(opts.notes);
  const amount = requireExceptionAmount(opts.amount);
  const createdBy = text(opts.createdBy).slice(0, 80) || null;
  const invoiceJson = JSON.stringify(invoiceIds);
  const caps = await loadExceptionWorkflowCaps();
  const id = newId();
  const sql = getSql();
  const resolved = resolvedTimestampNeeded(status, null);
  const saved = await wrapDb(async function () {
    try {
      const rows = await sql`
        INSERT INTO public.collection_exceptions (
          id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, notes, amount, created_by, created_at, updated_at, resolved_at, resolved_by
        ) VALUES (
          ${id}::uuid,
          ${opts.tenantId}::uuid,
          ${customerId},
          ${customerName},
          ${invoiceNum},
          ${invoiceJson}::jsonb,
          ${exceptionType},
          ${status},
          ${reason},
          ${notes},
          ${amount},
          ${createdBy},
          now(),
          now(),
          ${resolved ? new Date().toISOString() : null}::timestamptz,
          ${resolved ? createdBy : null}
        )
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, notes, amount, created_by, created_at, updated_at, resolved_at, resolved_by
      `;
      return rowToException(rows[0], caps);
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedExceptionCaps = emptyExceptionWorkflowCaps();
      const rows = await sql`
        INSERT INTO public.collection_exceptions (
          id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, created_by, created_at, updated_at
        ) VALUES (
          ${id}::uuid,
          ${opts.tenantId}::uuid,
          ${customerId},
          ${customerName},
          ${invoiceNum},
          ${invoiceJson}::jsonb,
          ${exceptionType},
          ${status},
          ${reason},
          ${createdBy},
          now(),
          now()
        )
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, created_by, created_at, updated_at
      `;
      return rowToException(rows[0], cachedExceptionCaps);
    }
  });
  await writeExceptionHistoryNote({
    tenantId: opts.tenantId,
    createdBy: createdBy,
    customerId: customerId,
    customerName: customerName,
    invoiceNum: invoiceNum,
    invoiceIds: invoiceIds,
    body: exceptionHistoryBody("created", {
      exceptionType: exceptionType,
      status: status,
      reason: reason,
      invoiceIds: invoiceIds,
    }),
  });
  return saved;
}

export async function updateException(opts: {
  tenantId: string;
  id: string;
  updatedBy?: string | null;
  exceptionType?: unknown;
  status?: unknown;
  reason?: unknown;
  notes?: unknown;
  amount?: unknown;
  invoiceNum?: unknown;
  invoiceIds?: unknown;
  clear?: unknown;
}): Promise<CollectionException | null> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  if (!isUuid(opts.id)) return null;
  const present = await ensureExceptionsSchema();
  if (!present) throw new Error(exceptionsDbSetupError(new Error('relation "collection_exceptions" does not exist')));
  const sql = getSql();
  const caps = await loadExceptionWorkflowCaps();
  const updatedBy = text(opts.updatedBy).slice(0, 80) || null;
  const result = await wrapDb(async function () {
    let existingRows;
    try {
      existingRows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, notes, amount, created_by, created_at, updated_at, resolved_at, resolved_by
        FROM public.collection_exceptions
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        LIMIT 1
      `;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedExceptionCaps = emptyExceptionWorkflowCaps();
      existingRows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, created_by, created_at, updated_at
        FROM public.collection_exceptions
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        LIMIT 1
      `;
    }
    if (!existingRows || !existingRows[0]) return null;
    const existing = rowToException(existingRows[0], cachedExceptionCaps || caps);
    let status = existing.status;
    if (opts.clear === true || opts.clear === "true" || opts.clear === 1) {
      status = "resolved";
    } else if (opts.status != null && opts.status !== "") {
      status = parseExceptionStatus(opts.status);
    }
    const exceptionType =
      opts.exceptionType != null && opts.exceptionType !== "" ? requireExceptionType(opts.exceptionType) : existing.exceptionType;
    const reason = opts.reason != null ? requireExceptionReason(opts.reason) : existing.reason;
    const notes = opts.notes != null ? parseExceptionNotes(opts.notes) : existing.notes;
    const amount = opts.amount !== undefined ? requireExceptionAmount(opts.amount) : existing.amount;
    const invoiceIds =
      opts.invoiceIds != null || opts.invoiceNum != null
        ? exceptionInvoiceIds(opts.invoiceIds, opts.invoiceNum)
        : existing.invoiceIds;
    const invoiceNum = invoiceIds[0] || existing.invoiceNum;
    const invoiceJson = JSON.stringify(invoiceIds);
    const markResolved = resolvedTimestampNeeded(status, existing.status);
    const reopen = shouldClearResolvedAt(status, existing.status);
    const resolvedAt = markResolved ? new Date().toISOString() : reopen ? null : existing.resolvedAt;
    const resolvedBy = markResolved ? updatedBy || existing.createdBy : reopen ? null : existing.resolvedBy;
    let saved: CollectionException | null = null;
    try {
      const rows = await sql`
        UPDATE public.collection_exceptions
        SET exception_type = ${exceptionType},
            status = ${status},
            reason = ${reason},
            notes = ${notes},
            amount = ${amount},
            invoice_num = ${invoiceNum},
            invoice_ids = ${invoiceJson}::jsonb,
            resolved_at = ${resolvedAt}::timestamptz,
            resolved_by = ${resolvedBy},
            updated_at = now()
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, notes, amount, created_by, created_at, updated_at, resolved_at, resolved_by
      `;
      saved = rows && rows[0] ? rowToException(rows[0], cachedExceptionCaps || caps) : null;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedExceptionCaps = emptyExceptionWorkflowCaps();
      const rows = await sql`
        UPDATE public.collection_exceptions
        SET exception_type = ${exceptionType},
            status = ${status},
            reason = ${reason},
            invoice_num = ${invoiceNum},
            invoice_ids = ${invoiceJson}::jsonb,
            updated_at = now()
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, exception_type, status, reason, created_by, created_at, updated_at
      `;
      saved = rows && rows[0] ? rowToException(rows[0], cachedExceptionCaps) : null;
    }
    return {
      saved: saved,
      existing: existing,
      status: status,
      exceptionType: exceptionType,
    };
  });
  if (!result || !result.saved) return null;
  const kind = result.status !== result.existing.status ? "status" : "updated";
  await writeExceptionHistoryNote({
    tenantId: opts.tenantId,
    createdBy: updatedBy || result.saved.createdBy,
    customerId: result.saved.customerId,
    customerName: result.saved.customerName,
    invoiceNum: result.saved.invoiceNum,
    invoiceIds: result.saved.invoiceIds,
    body: exceptionHistoryBody(kind, {
      exceptionType: result.exceptionType,
      status: result.status,
      reason: result.saved.reason,
      previousStatus: result.existing.status,
      invoiceIds: result.saved.invoiceIds,
    }),
  });
  return result.saved;
}

export async function loadExceptionSummaries(
  tenantId: string,
  filters: { customerId?: string | null; customerIds?: string[] | null } = {}
): Promise<{
  customers: ExceptionCustomerSummary[];
  byCustomerId: Record<string, ExceptionCustomerSummary>;
  openExceptions: CollectionException[];
  counts: { open: number; inReview: number; resolved: number; cancelled: number; total: number };
}> {
  const requested: string[] = [];
  const seen: Record<string, boolean> = {};
  function addId(value: unknown) {
    const id = text(value);
    if (!id || seen[id]) return;
    seen[id] = true;
    requested.push(id);
  }
  addId(filters.customerId);
  const extra = Array.isArray(filters.customerIds) ? filters.customerIds : [];
  for (let i = 0; i < extra.length; i++) addId(extra[i]);

  const rows = await listExceptions(tenantId, {
    customerId: requested.length === 1 ? requested[0] : null,
    customerIds: requested.length > 1 ? requested : null,
    limit: 5000,
  });
  let scoped = rows;
  if (requested.length > 1) {
    scoped = [];
    for (let j = 0; j < rows.length; j++) {
      if (seen[rows[j].customerId]) scoped.push(rows[j]);
    }
  }
  const customers = summarizeExceptionsByCustomer(scoped);
  const byCustomerId: Record<string, ExceptionCustomerSummary> = {};
  for (let k = 0; k < customers.length; k++) byCustomerId[customers[k].customerId] = customers[k];
  if (requested.length) {
    for (let n = 0; n < requested.length; n++) {
      const id = requested[n];
      if (!byCustomerId[id]) {
        const empty = emptyExceptionSummary(id);
        customers.push(empty);
        byCustomerId[id] = empty;
      }
    }
  }
  const openExceptions: CollectionException[] = [];
  const counts = { open: 0, inReview: 0, resolved: 0, cancelled: 0, total: scoped.length };
  for (let i = 0; i < scoped.length; i++) {
    const row = scoped[i];
    if (row.status === "open") counts.open += 1;
    else if (row.status === "in_review") counts.inReview += 1;
    else if (row.status === "resolved") counts.resolved += 1;
    else if (row.status === "cancelled") counts.cancelled += 1;
    if (isActiveExceptionStatus(row.status)) openExceptions.push(row);
  }
  return {
    customers: customers,
    byCustomerId: byCustomerId,
    openExceptions: openExceptions,
    counts: counts,
  };
}

export async function loadCustomerExceptions(
  tenantId: string,
  customerId: string
): Promise<{
  exceptions: CollectionException[];
  openExceptions: CollectionException[];
  openExceptionCount: number;
  excludeFromAging: boolean;
  excludeFromChase: boolean;
  capabilities: ExceptionWorkflowCaps;
  available: boolean;
}> {
  const id = requireCustomerId(customerId);
  const available = await exceptionsTableAvailable();
  const capabilities = available ? await loadExceptionWorkflowCaps() : emptyExceptionWorkflowCaps();
  if (!available) {
    return {
      exceptions: [],
      openExceptions: [],
      openExceptionCount: 0,
      excludeFromAging: false,
      excludeFromChase: false,
      capabilities: capabilities,
      available: false,
    };
  }
  const exceptions = await listExceptions(tenantId, { customerId: id, limit: 200 });
  const openExceptions: CollectionException[] = [];
  for (let i = 0; i < exceptions.length; i++) {
    if (isActiveExceptionStatus(exceptions[i].status)) openExceptions.push(exceptions[i]);
  }
  return {
    exceptions: exceptions,
    openExceptions: openExceptions,
    openExceptionCount: openExceptions.length,
    excludeFromAging: openExceptions.length > 0,
    excludeFromChase: openExceptions.length > 0,
    capabilities: capabilities,
    available: true,
  };
}
