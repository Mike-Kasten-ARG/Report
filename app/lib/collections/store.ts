import { getSql } from "../db";
import { resolveTenantIds } from "../tenantScopeQuery";
import {
  isCollectionsMissingColumn,
  isCollectionsMissingRelation,
  isCollectionsPermissionError,
  wrapCollectionsDb,
} from "./dbAccess";
import { upsertFollowUp } from "./followUpStore";
import { collectionsDbSetupError } from "./promisesSchema";
import {
  noteInvoiceIds,
  noteInvoiceIdsFromDb,
  parseLinkedPromiseId,
  parseNoteType,
  parseNoteTypeFilter,
} from "./noteModel";
import {
  brokenPromiseFollowUp,
  displayPromiseStatus,
  invoiceIdsFromDb,
  isOpenPromise,
  isPromiseBroken,
  parseFollowUpAt,
  parseInvoiceIds,
  parsePromiseStatus,
  pauseChaseFromPromises,
  requireFollowUpAt,
  shouldWriteBrokenFollowUp,
  summarizePromisesByCustomer,
  utcToday,
  type PromiseCustomerSummary,
} from "./promiseModel";
import {
  applyPartialPayment,
  emptyPromiseWorkflowCaps,
  moneyCents,
  promiseHistoryBody,
  remainingPromiseAmount,
  requirePromisedAt,
  resolvePromiseDates,
  shouldCachePromiseWorkflowCaps,
  type PromiseWorkflowCaps,
} from "./ptpWorkflow";
import { isUuid, newId } from "./ids";
import { exceptionCapabilitiesNote, type ExceptionWorkflowCaps } from "./exceptionWorkflow";
import { loadCustomerExceptions } from "./exceptionStore";
import type { CollectionException, CollectionNote, CollectionPromise } from "./types";

export type { CollectionNote, CollectionPromise };

export type PromiseListFilters = {
  customerId?: string | null;
  invoiceNum?: string | null;
  status?: string | null;
  broken?: boolean;
  from?: string | null;
  to?: string | null;
  limit?: number;
};

export { collectionsDbSetupError } from "./promisesSchema";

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

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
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

function requireAmount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("amount must be a number 0 or greater");
  return Math.round(n * 100) / 100;
}

function requireNoteBody(value: unknown): string {
  const body = String(value == null ? "" : value).trim();
  if (!body) throw new Error("Note text is required");
  if (body.length > 8000) throw new Error("Note text is too long");
  return body;
}

function storedStatusForWrite(
  status: unknown,
  followUpAt: string,
  fallback: string,
  today?: string,
  promisedAt?: string
) {
  const parsed = parsePromiseStatus(status, parsePromiseStatus(fallback));
  if (isPromiseBroken(parsed, followUpAt, today, promisedAt) && parsed === "open") return "broken" as const;
  return parsed;
}

let cachedPromiseCaps: PromiseWorkflowCaps | null = null;

export function resetPromiseWorkflowCapsForTests() {
  cachedPromiseCaps = null;
}

async function loadPromiseWorkflowCaps(): Promise<PromiseWorkflowCaps> {
  if (shouldCachePromiseWorkflowCaps(cachedPromiseCaps)) return cachedPromiseCaps as PromiseWorkflowCaps;
  const sql = getSql();
  const caps: PromiseWorkflowCaps = { promisedAt: false, paidAmount: false };
  try {
    await sql`SELECT promised_at FROM public.collection_promises LIMIT 0`;
    caps.promisedAt = true;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e) && !isCollectionsMissingRelation(e) && !isCollectionsPermissionError(e)) {
      throw e;
    }
  }
  try {
    await sql`SELECT paid_amount FROM public.collection_promises LIMIT 0`;
    caps.paidAmount = true;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e) && !isCollectionsMissingRelation(e) && !isCollectionsPermissionError(e)) {
      throw e;
    }
  }
  cachedPromiseCaps = shouldCachePromiseWorkflowCaps(caps) ? caps : null;
  return caps;
}

export async function getPromiseWorkflowCaps(): Promise<PromiseWorkflowCaps> {
  try {
    await ensureCollectionsContextSchema();
    return await loadPromiseWorkflowCaps();
  } catch {
    return emptyPromiseWorkflowCaps();
  }
}

function rowToPromise(row: any, today?: string, caps?: PromiseWorkflowCaps): CollectionPromise {
  const followUpAt = parseFollowUpAt(row.follow_up_at) || "";
  const hasPromised = !caps || caps.promisedAt;
  const promisedAt = hasPromised ? parseFollowUpAt(row.promised_at) || followUpAt : followUpAt;
  const stored = parsePromiseStatus(row.status);
  const broken = isPromiseBroken(stored, followUpAt, today, promisedAt);
  const invoiceIds = invoiceIdsFromDb(row.invoice_ids, row.invoice_num);
  const amount = money(row.amount);
  const paidAmount = !caps || caps.paidAmount ? money(row.paid_amount) : 0;
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    customerId: text(row.customer_id, "Unknown"),
    customerName: text(row.customer_name, text(row.customer_id, "Unknown")),
    invoiceNum: invoiceIds[0] || optionalInvoice(row.invoice_num),
    invoiceIds: invoiceIds,
    amount: amount,
    promisedAt: promisedAt,
    followUpAt: followUpAt,
    paidAmount: paidAmount,
    remainingAmount: remainingPromiseAmount(amount, paidAmount),
    status: displayPromiseStatus(stored, followUpAt, today, promisedAt),
    broken: broken,
    pauseChase: isOpenPromise(stored, followUpAt, today, promisedAt),
    createdBy: text(row.created_by) || null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToNote(row: any): CollectionNote {
  const invoiceIds = noteInvoiceIdsFromDb(row.invoice_ids, row.invoice_num);
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    customerId: text(row.customer_id, "Unknown"),
    customerName: text(row.customer_name, text(row.customer_id, "Unknown")),
    invoiceNum: invoiceIds[0] || optionalInvoice(row.invoice_num),
    invoiceIds: invoiceIds,
    noteType: parseNoteType(row.note_type),
    promiseId: parseLinkedPromiseId(row.promise_id),
    body: String(row.body || ""),
    createdBy: text(row.created_by) || null,
    createdAt: iso(row.created_at),
  };
}

/**
 * Probe-before-CREATE. If collection_promises / collection_notes already exist,
 * never CREATE — even when the app role cannot CREATE on public.
 * Probe SELECT invoice_ids / note_type / promise_id; missing column → ALTER TODO.
 */
export async function ensurePromisesSchema() {
  const sql = getSql();
  let hasPromises = false;
  let hasNotes = false;
  try {
    const rows = await sql`
      SELECT
        (
          to_regclass('public.collection_promises') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'collection_promises'
          )
        ) AS promises,
        (
          to_regclass('public.collection_notes') IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'collection_notes'
          )
        ) AS notes
    `;
    const row = (rows && rows[0] ? rows[0] : {}) as { promises?: unknown; notes?: unknown };
    hasPromises = relPresent(row.promises);
    hasNotes = relPresent(row.notes);
  } catch (probeErr: unknown) {
    if (isCollectionsPermissionError(probeErr) && !isCollectionsMissingRelation(probeErr)) {
      throw new Error(collectionsDbSetupError(probeErr));
    }
    throw probeErr;
  }

  async function probeExistingColumns(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (e: unknown) {
      if (
        isCollectionsMissingColumn(e) ||
        isCollectionsPermissionError(e) ||
        isCollectionsMissingRelation(e)
      ) {
        throw new Error(collectionsDbSetupError(e));
      }
      throw e;
    }
  }

  if (hasPromises) {
    await probeExistingColumns(function () {
      return sql`SELECT invoice_ids FROM public.collection_promises LIMIT 0`;
    });
    await loadPromiseWorkflowCaps();
  }
  if (hasNotes) {
    await probeExistingColumns(function () {
      return sql`SELECT invoice_ids, note_type, promise_id FROM public.collection_notes LIMIT 0`;
    });
  }
  if (hasPromises && hasNotes) return;

  try {
    if (!hasPromises) {
      await sql`
        CREATE TABLE IF NOT EXISTS public.collection_promises (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id),
          customer_id text NOT NULL,
          customer_name text NOT NULL DEFAULT '',
          invoice_num text,
          invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          amount numeric NOT NULL DEFAULT 0,
          promised_at date,
          paid_amount numeric NOT NULL DEFAULT 0,
          follow_up_at date NOT NULL,
          status text NOT NULL DEFAULT 'open',
          created_by text,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_promises_tenant_follow_up_idx
        ON public.collection_promises (tenant_id, follow_up_at, status)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_promises_tenant_customer_idx
        ON public.collection_promises (tenant_id, customer_id, created_at DESC)
      `;
    }
    if (!hasNotes) {
      await sql`
        CREATE TABLE IF NOT EXISTS public.collection_notes (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id),
          customer_id text NOT NULL,
          customer_name text NOT NULL DEFAULT '',
          invoice_num text,
          invoice_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          note_type text NOT NULL DEFAULT 'call_log',
          promise_id uuid,
          body text NOT NULL,
          created_by text,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_notes_tenant_customer_idx
        ON public.collection_notes (tenant_id, customer_id, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS collection_notes_tenant_type_idx
        ON public.collection_notes (tenant_id, note_type, created_at DESC)
      `;
    }
  } catch (e: unknown) {
    throw new Error(collectionsDbSetupError(e));
  }
}

export async function ensureCollectionsContextSchema() {
  return ensurePromisesSchema();
}

function wrapDb<T>(fn: () => Promise<T>): Promise<T> {
  return wrapCollectionsDb(fn, collectionsDbSetupError);
}

/**
 * Last write wins on collection_task_follow_ups. GET /api/collections/tasks
 * merges AR-aging rows with stored follow-ups, so a manual create-task or PTP
 * date still appears on the calendar when aging is empty.
 */
async function writeCalendarFollowUp(opts: {
  tenantId: string;
  customerId: string;
  customerName?: string | null;
  followUpAt: string;
  userId?: string | null;
  source?: "task" | "promise";
}) {
  const write = brokenPromiseFollowUp({ customerId: opts.customerId, followUpAt: opts.followUpAt });
  if (write.taskId === "cust:") return;
  await upsertFollowUp({
    tenantId: opts.tenantId,
    taskId: write.taskId,
    followUpAt: opts.followUpAt,
    userId: text(opts.userId) || undefined,
    source: opts.source || "promise",
    customerName: opts.customerName,
  });
}

async function writeBrokenFollowUp(opts: { tenantId: string; customerId: string; userId?: string | null }) {
  const write = brokenPromiseFollowUp({ customerId: opts.customerId, followUpAt: utcToday() });
  if (write.taskId === "cust:") return;
  await upsertFollowUp({
    tenantId: opts.tenantId,
    taskId: write.taskId,
    followUpAt: write.followUpAt,
    userId: text(opts.userId) || undefined,
    source: write.source,
  });
}

export async function listPromises(tenantId: string | string[], filters: PromiseListFilters = {}): Promise<CollectionPromise[]> {
  const tenantIds = resolveTenantIds({ tenantId: Array.isArray(tenantId) ? null : tenantId, tenantIds: Array.isArray(tenantId) ? tenantId : null });
  await ensureCollectionsContextSchema();
  const sql = getSql();
  const customerId = text(filters.customerId) || null;
  const invoiceNum = text(filters.invoiceNum) || null;
  const invoiceJson = JSON.stringify(invoiceNum ? [invoiceNum] : []);
  const status = text(filters.status).toLowerCase();
  const from = parseFollowUpAt(filters.from);
  const to = parseFollowUpAt(filters.to);
  const brokenOnly = filters.broken === true;
  const today = utcToday();
  const limit = Math.min(5000, Math.max(1, Number(filters.limit) || 200));

  const caps = await loadPromiseWorkflowCaps();
  return wrapDb(async function () {
    let rows;
    try {
      rows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, promised_at, paid_amount, follow_up_at, status, created_by, created_at, updated_at
        FROM public.collection_promises
        WHERE tenant_id = ANY(${tenantIds}::uuid[])
          AND (${customerId}::text IS NULL OR customer_id = ${customerId})
          AND (
            ${invoiceNum}::text IS NULL
            OR invoice_num = ${invoiceNum}
            OR invoice_ids @> ${invoiceJson}::jsonb
          )
          AND (${from}::date IS NULL OR follow_up_at >= ${from}::date)
          AND (${to}::date IS NULL OR follow_up_at <= ${to}::date)
          AND (
            ${status}::text IS NULL OR ${status} = '' OR ${status} = 'all'
            OR (
              ${status} = 'broken'
              AND (
                status = 'broken'
                OR (status = 'open' AND COALESCE(promised_at, follow_up_at) < ${today}::date)
              )
            )
            OR (
              ${status} <> 'broken'
              AND status = ${status}
            )
          )
          AND (
            ${brokenOnly}::boolean IS NOT TRUE
            OR status = 'broken'
            OR (status = 'open' AND COALESCE(promised_at, follow_up_at) < ${today}::date)
          )
        ORDER BY COALESCE(promised_at, follow_up_at) ASC, created_at DESC
        LIMIT ${limit}
      `;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedPromiseCaps = { promisedAt: false, paidAmount: false };
      rows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, follow_up_at, status, created_by, created_at, updated_at
        FROM public.collection_promises
        WHERE tenant_id = ANY(${tenantIds}::uuid[])
          AND (${customerId}::text IS NULL OR customer_id = ${customerId})
          AND (
            ${invoiceNum}::text IS NULL
            OR invoice_num = ${invoiceNum}
            OR invoice_ids @> ${invoiceJson}::jsonb
          )
          AND (${from}::date IS NULL OR follow_up_at >= ${from}::date)
          AND (${to}::date IS NULL OR follow_up_at <= ${to}::date)
          AND (
            ${status}::text IS NULL OR ${status} = '' OR ${status} = 'all'
            OR (
              ${status} = 'broken'
              AND (
                status = 'broken'
                OR (status = 'open' AND follow_up_at < ${today}::date)
              )
            )
            OR (
              ${status} <> 'broken'
              AND status = ${status}
            )
          )
          AND (
            ${brokenOnly}::boolean IS NOT TRUE
            OR status = 'broken'
            OR (status = 'open' AND follow_up_at < ${today}::date)
          )
        ORDER BY follow_up_at ASC, created_at DESC
        LIMIT ${limit}
      `;
    }
    const resolvedCaps = cachedPromiseCaps || caps;
    const out: CollectionPromise[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToPromise(rows[i], today, resolvedCaps));
    return out;
  });
}

export async function loadPromiseSummaries(
  tenantId: string,
  filters: { customerId?: string | null; customerIds?: string[] | null } = {}
): Promise<{ customers: PromiseCustomerSummary[]; byCustomerId: Record<string, PromiseCustomerSummary> }> {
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

  const promises = await listPromises(tenantId, {
    customerId: requested.length === 1 ? requested[0] : null,
    limit: 5000,
  });
  let rows = promises;
  if (requested.length > 1) {
    rows = [];
    for (let j = 0; j < promises.length; j++) {
      if (seen[promises[j].customerId]) rows.push(promises[j]);
    }
  }
  const customers = summarizePromisesByCustomer(rows);
  const byCustomerId: Record<string, PromiseCustomerSummary> = {};
  for (let k = 0; k < customers.length; k++) byCustomerId[customers[k].customerId] = customers[k];
  if (requested.length) {
    for (let n = 0; n < requested.length; n++) {
      const id = requested[n];
      if (!byCustomerId[id]) {
        const empty: PromiseCustomerSummary = {
          customerId: id,
          customerName: id,
          brokenPromiseCount: 0,
          openPromiseCount: 0,
          pauseChase: false,
          remainingAmount: 0,
          brokenRemainingAmount: 0,
          latestPromisedAt: null,
          latestFollowUpAt: null,
        };
        customers.push(empty);
        byCustomerId[id] = empty;
      }
    }
  }
  return { customers: customers, byCustomerId: byCustomerId };
}

export async function createPromise(opts: {
  tenantId: string;
  createdBy?: string | null;
  customerId: unknown;
  customerName?: unknown;
  invoiceNum?: unknown;
  invoiceIds?: unknown;
  amount: unknown;
  followUpAt?: unknown;
  promisedAt?: unknown;
  status?: unknown;
}): Promise<CollectionPromise> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const customerId = requireCustomerId(opts.customerId);
  const customerName = text(opts.customerName, customerId).slice(0, 200);
  const invoiceIds = parseInvoiceIds(opts.invoiceIds, opts.invoiceNum);
  const invoiceNum = invoiceIds[0] || optionalInvoice(opts.invoiceNum);
  const amount = requireAmount(opts.amount);
  const dates = resolvePromiseDates({ promisedAt: opts.promisedAt, followUpAt: opts.followUpAt });
  const followUpAt = dates.followUpAt;
  const promisedAt = dates.promisedAt;
  const storedStatus = storedStatusForWrite(opts.status, followUpAt, "open", undefined, promisedAt);
  const createdBy = text(opts.createdBy).slice(0, 80) || null;
  const invoiceJson = JSON.stringify(invoiceIds);
  await ensureCollectionsContextSchema();
  const caps = await loadPromiseWorkflowCaps();
  const id = newId();
  const sql = getSql();
  const saved = await wrapDb(async function () {
    try {
      const rows = await sql`
        INSERT INTO public.collection_promises (
          id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, promised_at, paid_amount, follow_up_at, status, created_by, created_at, updated_at
        ) VALUES (
          ${id}::uuid,
          ${opts.tenantId}::uuid,
          ${customerId},
          ${customerName},
          ${invoiceNum},
          ${invoiceJson}::jsonb,
          ${amount},
          ${promisedAt}::date,
          ${0},
          ${followUpAt}::date,
          ${storedStatus},
          ${createdBy},
          now(),
          now()
        )
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, promised_at, paid_amount, follow_up_at, status, created_by, created_at, updated_at
      `;
      return rowToPromise(rows[0], undefined, caps);
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedPromiseCaps = { promisedAt: false, paidAmount: false };
      const rows = await sql`
        INSERT INTO public.collection_promises (
          id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, follow_up_at, status, created_by, created_at, updated_at
        ) VALUES (
          ${id}::uuid,
          ${opts.tenantId}::uuid,
          ${customerId},
          ${customerName},
          ${invoiceNum},
          ${invoiceJson}::jsonb,
          ${amount},
          ${followUpAt}::date,
          ${storedStatus},
          ${createdBy},
          now(),
          now()
        )
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, follow_up_at, status, created_by, created_at, updated_at
      `;
      return rowToPromise(rows[0], undefined, cachedPromiseCaps);
    }
  });
  try {
    await writeCalendarFollowUp({
      tenantId: opts.tenantId,
      customerId: customerId,
      customerName: customerName,
      followUpAt: followUpAt,
      userId: createdBy,
      source: "promise",
    });
  } catch {
    // Promise is saved; calendar write retries on the next follow-up or PTP update.
  }
  if (shouldWriteBrokenFollowUp("open", storedStatus)) {
    await writeBrokenFollowUp({ tenantId: opts.tenantId, customerId: customerId, userId: createdBy });
  }
  await writePromiseHistoryNote({
    tenantId: opts.tenantId,
    createdBy: createdBy,
    customerId: customerId,
    customerName: customerName,
    invoiceNum: invoiceNum,
    invoiceIds: invoiceIds,
    promiseId: saved.id,
    body: promiseHistoryBody("created", {
      amount: saved.amount,
      promisedAt: saved.promisedAt,
      followUpAt: saved.followUpAt,
    }),
  });
  return saved;
}

export async function updatePromise(opts: {
  tenantId: string;
  id: string;
  status?: unknown;
  amount?: unknown;
  followUpAt?: unknown;
  promisedAt?: unknown;
  invoiceIds?: unknown;
  invoiceNum?: unknown;
  paidAmount?: unknown;
  payment?: unknown;
}): Promise<CollectionPromise | null> {
  if (!isUuid(opts.tenantId) || !isUuid(opts.id)) return null;
  await ensureCollectionsContextSchema();
  const caps = await loadPromiseWorkflowCaps();
  const sql = getSql();
  const result = await wrapDb(async function () {
    let existingRows;
    try {
      existingRows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, promised_at, paid_amount, follow_up_at, status, created_by, created_at, updated_at
        FROM public.collection_promises
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        LIMIT 1
      `;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedPromiseCaps = { promisedAt: false, paidAmount: false };
      existingRows = await sql`
        SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, follow_up_at, status, created_by, created_at, updated_at
        FROM public.collection_promises
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        LIMIT 1
      `;
    }
    if (!existingRows || !existingRows[0]) return null;
    const resolvedCaps = cachedPromiseCaps || caps;
    const existingStored = parsePromiseStatus(existingRows[0].status);
    const existing = rowToPromise(existingRows[0], undefined, resolvedCaps);
    const followUpAt = opts.followUpAt != null ? requireFollowUpAt(opts.followUpAt) : existing.followUpAt;
    const promisedAt =
      opts.promisedAt != null ? requirePromisedAt(opts.promisedAt) : existing.promisedAt || followUpAt;
    let storedStatus =
      opts.status != null
        ? storedStatusForWrite(opts.status, followUpAt, existingStored, undefined, promisedAt)
        : storedStatusForWrite(existingStored, followUpAt, existingStored, undefined, promisedAt);
    const amount = opts.amount != null ? requireAmount(opts.amount) : existing.amount;
    let paidAmount = existing.paidAmount;
    let historyKind: "status" | "partial" | null = opts.status != null && parsePromiseStatus(opts.status) !== existingStored ? "status" : null;
    let paymentAmount = 0;
    if (opts.payment != null) {
      const applied = applyPartialPayment({
        amount: amount,
        paidAmount: paidAmount,
        payment: opts.payment,
        status: storedStatus,
      });
      paidAmount = applied.paidAmount;
      storedStatus = applied.status;
      paymentAmount = moneyCents(opts.payment);
      historyKind = "partial";
    } else if (opts.paidAmount != null) {
      paidAmount = requireAmount(opts.paidAmount);
      if (paidAmount > amount) paidAmount = amount;
      if (remainingPromiseAmount(amount, paidAmount) <= 0 && storedStatus !== "cancelled") storedStatus = "kept";
      historyKind = "partial";
      paymentAmount = Math.max(0, moneyCents(paidAmount - existing.paidAmount));
    } else if (storedStatus === "kept" && paidAmount < amount) {
      paidAmount = amount;
    }
    const invoiceIds =
      opts.invoiceIds != null || opts.invoiceNum != null
        ? parseInvoiceIds(opts.invoiceIds, opts.invoiceNum)
        : existing.invoiceIds;
    const invoiceNum = invoiceIds[0] || existing.invoiceNum;
    const invoiceJson = JSON.stringify(invoiceIds);
    let saved: CollectionPromise | null = null;
    try {
      const rows = await sql`
        UPDATE public.collection_promises
        SET status = ${storedStatus},
            amount = ${amount},
            promised_at = ${promisedAt}::date,
            paid_amount = ${paidAmount},
            follow_up_at = ${followUpAt}::date,
            invoice_num = ${invoiceNum},
            invoice_ids = ${invoiceJson}::jsonb,
            updated_at = now()
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, promised_at, paid_amount, follow_up_at, status, created_by, created_at, updated_at
      `;
      saved = rows && rows[0] ? rowToPromise(rows[0], undefined, resolvedCaps) : null;
    } catch (e: unknown) {
      if (!isCollectionsMissingColumn(e)) throw e;
      cachedPromiseCaps = { promisedAt: false, paidAmount: false };
      if (opts.payment != null || opts.paidAmount != null) {
        throw new Error("Partial payments need the paid_amount column. Run app/lib/collections/owner-setup.sql as the database owner.");
      }
      const rows = await sql`
        UPDATE public.collection_promises
        SET status = ${storedStatus},
            amount = ${amount},
            follow_up_at = ${followUpAt}::date,
            invoice_num = ${invoiceNum},
            invoice_ids = ${invoiceJson}::jsonb,
            updated_at = now()
        WHERE id = ${opts.id}::uuid AND tenant_id = ${opts.tenantId}::uuid
        RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, amount, follow_up_at, status, created_by, created_at, updated_at
      `;
      saved = rows && rows[0] ? rowToPromise(rows[0], undefined, cachedPromiseCaps) : null;
    }
    return {
      saved: saved,
      existingStored: existingStored,
      storedStatus: storedStatus,
      customerId: existing.customerId,
      historyKind: historyKind,
      paymentAmount: paymentAmount,
      previousPaid: existing.paidAmount,
    };
  });
  if (!result || !result.saved) return null;
  try {
    await writeCalendarFollowUp({
      tenantId: opts.tenantId,
      customerId: result.customerId,
      customerName: result.saved.customerName,
      followUpAt: result.saved.followUpAt,
      userId: result.saved.createdBy,
      source: "promise",
    });
  } catch {
    // Promise is saved; calendar write retries on the next follow-up or PTP update.
  }
  if (shouldWriteBrokenFollowUp(result.existingStored, result.storedStatus)) {
    await writeBrokenFollowUp({
      tenantId: opts.tenantId,
      customerId: result.customerId,
      userId: result.saved.createdBy,
    });
  }
  if (result.historyKind) {
    await writePromiseHistoryNote({
      tenantId: opts.tenantId,
      createdBy: result.saved.createdBy,
      customerId: result.saved.customerId,
      customerName: result.saved.customerName,
      invoiceNum: result.saved.invoiceNum,
      invoiceIds: result.saved.invoiceIds,
      promiseId: result.saved.id,
      body: promiseHistoryBody(result.historyKind, {
        amount: result.saved.amount,
        promisedAt: result.saved.promisedAt,
        followUpAt: result.saved.followUpAt,
        status: result.saved.status,
        payment: result.paymentAmount,
        paidAmount: result.saved.paidAmount,
        remainingAmount: result.saved.remainingAmount,
      }),
    });
  }
  return result.saved;
}

export async function listNotes(
  tenantId: string | string[],
  filters: {
    customerId?: string | null;
    invoiceNum?: string | null;
    noteType?: string | null;
    promiseId?: string | null;
    limit?: number;
  } = {}
): Promise<CollectionNote[]> {
  const tenantIds = resolveTenantIds({ tenantId: Array.isArray(tenantId) ? null : tenantId, tenantIds: Array.isArray(tenantId) ? tenantId : null });
  await ensureCollectionsContextSchema();
  const sql = getSql();
  const customerId = text(filters.customerId) || null;
  const invoiceNum = text(filters.invoiceNum) || null;
  const invoiceJson = JSON.stringify(invoiceNum ? [invoiceNum] : []);
  const noteType = parseNoteTypeFilter(filters.noteType);
  const promiseId = parseLinkedPromiseId(filters.promiseId);
  const limit = Math.min(500, Math.max(1, Number(filters.limit) || 200));
  return wrapDb(async function () {
    const rows = await sql`
      SELECT id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, note_type, promise_id, body, created_by, created_at
      FROM public.collection_notes
      WHERE tenant_id = ANY(${tenantIds}::uuid[])
        AND (${customerId}::text IS NULL OR customer_id = ${customerId})
        AND (
          ${invoiceNum}::text IS NULL
          OR invoice_num = ${invoiceNum}
          OR invoice_ids @> ${invoiceJson}::jsonb
        )
        AND (${noteType}::text IS NULL OR note_type = ${noteType})
        AND (${promiseId}::uuid IS NULL OR promise_id = ${promiseId}::uuid)
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    const out: CollectionNote[] = [];
    for (let i = 0; i < rows.length; i++) out.push(rowToNote(rows[i]));
    return out;
  });
}

async function assertPromiseLink(opts: { tenantId: string; customerId: string; promiseId: string | null }) {
  if (!opts.promiseId) return;
  const sql = getSql();
  const rows = await sql`
    SELECT id
    FROM public.collection_promises
    WHERE id = ${opts.promiseId}::uuid
      AND tenant_id = ${opts.tenantId}::uuid
      AND customer_id = ${opts.customerId}
    LIMIT 1
  `;
  if (!rows || !rows[0]) {
    throw new Error("promiseId must match a promise-to-pay on this customer");
  }
}

export async function createNote(opts: {
  tenantId: string;
  createdBy?: string | null;
  customerId: unknown;
  customerName?: unknown;
  invoiceNum?: unknown;
  invoiceIds?: unknown;
  noteType?: unknown;
  promiseId?: unknown;
  body: unknown;
}): Promise<CollectionNote> {
  if (!isUuid(opts.tenantId)) throw new Error("Select a tenant");
  const customerId = requireCustomerId(opts.customerId);
  const customerName = text(opts.customerName, customerId).slice(0, 200);
  const invoiceIds = noteInvoiceIds(opts.invoiceIds, opts.invoiceNum);
  const invoiceNum = invoiceIds[0] || optionalInvoice(opts.invoiceNum);
  const invoiceJson = JSON.stringify(invoiceIds);
  const noteType = parseNoteType(opts.noteType);
  const promiseId = parseLinkedPromiseId(opts.promiseId);
  const body = requireNoteBody(opts.body);
  const createdBy = text(opts.createdBy).slice(0, 80) || null;
  await ensureCollectionsContextSchema();
  await wrapDb(async function () {
    await assertPromiseLink({ tenantId: opts.tenantId, customerId: customerId, promiseId: promiseId });
    return true;
  });
  const id = newId();
  const sql = getSql();
  return wrapDb(async function () {
    const rows = await sql`
      INSERT INTO public.collection_notes (
        id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, note_type, promise_id, body, created_by, created_at
      ) VALUES (
        ${id}::uuid,
        ${opts.tenantId}::uuid,
        ${customerId},
        ${customerName},
        ${invoiceNum},
        ${invoiceJson}::jsonb,
        ${noteType},
        ${promiseId}::uuid,
        ${body},
        ${createdBy},
        now()
      )
      RETURNING id, tenant_id, customer_id, customer_name, invoice_num, invoice_ids, note_type, promise_id, body, created_by, created_at
    `;
    return rowToNote(rows[0]);
  });
}

async function writePromiseHistoryNote(opts: {
  tenantId: string;
  createdBy?: string | null;
  customerId: string;
  customerName: string;
  invoiceNum?: string | null;
  invoiceIds?: string[];
  promiseId: string;
  body: string;
}) {
  try {
    await createNote({
      tenantId: opts.tenantId,
      createdBy: opts.createdBy,
      customerId: opts.customerId,
      customerName: opts.customerName,
      invoiceNum: opts.invoiceNum,
      invoiceIds: opts.invoiceIds,
      noteType: "promise_note",
      promiseId: opts.promiseId,
      body: opts.body,
    });
  } catch {
    // History is best-effort; the PTP row is the source of truth.
  }
}

async function persistOverduePromises(tenantId: string, customerId: string) {
  const sql = getSql();
  const today = utcToday();
  let rows;
  try {
    rows = await sql`
      UPDATE public.collection_promises
      SET status = 'broken', updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid
        AND customer_id = ${customerId}
        AND status = 'open'
        AND COALESCE(promised_at, follow_up_at) < ${today}::date
      RETURNING id
    `;
  } catch (e: unknown) {
    if (!isCollectionsMissingColumn(e)) throw e;
    cachedPromiseCaps = { promisedAt: false, paidAmount: cachedPromiseCaps ? cachedPromiseCaps.paidAmount : false };
    rows = await sql`
      UPDATE public.collection_promises
      SET status = 'broken', updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid
        AND customer_id = ${customerId}
        AND status = 'open'
        AND follow_up_at < ${today}::date
      RETURNING id
    `;
  }
  if (rows && rows.length) {
    try {
      await writeBrokenFollowUp({ tenantId: tenantId, customerId: customerId });
    } catch {
      // Status is already broken; calendar write retries on the next promise update.
    }
  }
}

export async function loadCustomerContext(tenantId: string, customerId: string): Promise<{
  customerId: string;
  promises: CollectionPromise[];
  notes: CollectionNote[];
  brokenPromises: CollectionPromise[];
  brokenPromiseCount: number;
  openPromiseCount: number;
  pauseChase: boolean;
  capabilities: PromiseWorkflowCaps;
  exceptions: CollectionException[];
  openExceptions: CollectionException[];
  openExceptionCount: number;
  excludeFromAging: boolean;
  excludeFromChase: boolean;
  exceptionCapabilities: ExceptionWorkflowCaps;
  exceptionSetupNote: string | null;
  exceptionsAvailable: boolean;
}> {
  const id = requireCustomerId(customerId);
  await ensureCollectionsContextSchema();
  const capabilities = await loadPromiseWorkflowCaps();
  await wrapDb(async function () {
    await persistOverduePromises(tenantId, id);
    return true;
  });
  const [promises, notes, exceptionCtx] = await Promise.all([
    listPromises(tenantId, { customerId: id, limit: 200 }),
    listNotes(tenantId, { customerId: id, limit: 200 }),
    loadCustomerExceptions(tenantId, id).catch(function () {
      return null;
    }),
  ]);
  const brokenPromises: CollectionPromise[] = [];
  let openPromiseCount = 0;
  for (let i = 0; i < promises.length; i++) {
    if (promises[i].broken) brokenPromises.push(promises[i]);
    if (promises[i].pauseChase) openPromiseCount += 1;
  }
  const exceptions = exceptionCtx ? exceptionCtx.exceptions : [];
  const openExceptions = exceptionCtx ? exceptionCtx.openExceptions : [];
  return {
    customerId: id,
    promises: promises,
    notes: notes,
    brokenPromises: brokenPromises,
    brokenPromiseCount: brokenPromises.length,
    openPromiseCount: openPromiseCount,
    pauseChase: pauseChaseFromPromises(promises),
    capabilities: cachedPromiseCaps || capabilities,
    exceptions: exceptions,
    openExceptions: openExceptions,
    openExceptionCount: openExceptions.length,
    excludeFromAging: exceptionCtx ? exceptionCtx.excludeFromAging : false,
    excludeFromChase: exceptionCtx ? exceptionCtx.excludeFromChase : false,
    exceptionCapabilities: exceptionCtx ? exceptionCtx.capabilities : { notes: false, amount: false, resolvedAt: false },
    exceptionSetupNote: exceptionCapabilitiesNote(
      exceptionCtx ? exceptionCtx.capabilities : { notes: false, amount: false, resolvedAt: false },
      !!(exceptionCtx && exceptionCtx.available)
    ),
    exceptionsAvailable: !!(exceptionCtx && exceptionCtx.available),
  };
}
