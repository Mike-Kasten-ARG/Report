import { randomUUID } from "crypto";
import { getInvoice, getTemplate, mapInvoice, type InvoiceRow, type TemplateRow } from "../mcubedAr";
import { getArSql } from "../mcubedAr/sql";
import type { MemoryArStore } from "../mcubedAr/testHarness";
import {
  HELD_CPO_LABEL,
  INVOICE_NOT_OPEN_EMAIL,
  MAX_SEND_ATTEMPTS,
  STUCK_SEND_AGE_MINUTES,
  STUCK_SEND_ERROR,
  dbEmailIdempotencyKey,
  isoStamp,
  isTerminalDelivery,
  publicArEmailError,
  terminalDeliveryStatus,
  type ArEmailLog,
  type ArEmailStatus,
} from "./types";

export type ArSqlFn = (text: string, params?: unknown[]) => Promise<unknown>;

export type ArStore = {
  findTemplate(id: string): Promise<TemplateRow | null>;
  findInvoice(id: string): Promise<InvoiceRow | null>;
  insertEmailLog(input: {
    invoice_id: string;
    to_email: string;
    status: ArEmailStatus;
    error?: string | null;
  }): Promise<ArEmailLog>;
  findEmailByInvoice(invoiceId: string): Promise<ArEmailLog | null>;
  findEmailById(id: string): Promise<ArEmailLog | null>;
  claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]): Promise<ArEmailLog | null>;
  markEmailSent(input: { id: string; resendId: string; sentAt?: string | null; error?: string | null }): Promise<ArEmailLog>;
  saveEmailLog(row: ArEmailLog): Promise<ArEmailLog>;
  updateDeliveryStatus(input: {
    id: string;
    deliveryStatus: string | null;
    deliveryCheckedAt?: string | null;
  }): Promise<ArEmailLog | null>;
  holdEmailLog(id: string, error?: string | null): Promise<ArEmailLog | null>;
  cancelEmailsForClosedInvoices(): Promise<ArEmailLog[]>;
  releaseStuckSending(): Promise<ArEmailLog[]>;
  listSendableEmails(): Promise<ArEmailLog[]>;
  listDeliveryRefreshBatch(limit: number): Promise<ArEmailLog[]>;
  writeCount(): number;
};

const EMAIL_LOG_COLUMNS =
  "id, invoice_id, to_email, idempotency_key, status, resend_id, error, attempts, sent_at, delivery_status, delivery_checked_at";

function emailLogSelect(alias?: string) {
  const prefix = alias ? alias + "." : "";
  const cols = EMAIL_LOG_COLUMNS.split(", ");
  const out: string[] = [];
  for (let i = 0; i < cols.length; i++) out.push(prefix + cols[i]);
  return out.join(", ");
}

const FORWARD_STATUSES = "('pending', 'failed', 'sending')";
const UPSERT_GUARD =
  "public.mcubed_ar_email_log.resend_id IS NULL AND public.mcubed_ar_email_log.status NOT IN ('sent', 'sending')";

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function mapEmail(row: Record<string, unknown>): ArEmailLog {
  return {
    id: text(row.id),
    invoice_id: text(row.invoice_id),
    to_email: text(row.to_email),
    idempotency_key: text(row.idempotency_key),
    status: (text(row.status) as ArEmailStatus) || "pending",
    resend_id: row.resend_id == null || row.resend_id === "" ? null : text(row.resend_id),
    error: row.error == null || row.error === "" ? null : publicArEmailError(text(row.error)),
    attempts: Number(row.attempts) || 0,
    sent_at: isoStamp(row.sent_at),
    delivery_status: row.delivery_status == null || row.delivery_status === "" ? null : text(row.delivery_status),
    delivery_checked_at: isoStamp(row.delivery_checked_at),
  };
}

function keepAcceptedSend(row: ArEmailLog, existing?: ArEmailLog | null): ArEmailLog {
  const currentSent = existing && (existing.status === "sent" || text(existing.resend_id));
  const resend = text(row.resend_id) || (existing ? text(existing.resend_id) : "");
  if (currentSent && !resend) {
    return {
      ...existing!,
      sent_at: isoStamp(existing!.sent_at),
      delivery_checked_at: isoStamp(existing!.delivery_checked_at),
    };
  }
  if (!resend) return { ...row, sent_at: isoStamp(row.sent_at), delivery_checked_at: isoStamp(row.delivery_checked_at) };
  return {
    ...row,
    resend_id: resend,
    status: "sent",
    sent_at: isoStamp(row.sent_at) || (existing ? existing.sent_at : null),
    delivery_checked_at: isoStamp(row.delivery_checked_at),
  };
}

function emailStatusLocked(row: { status?: unknown; resend_id?: unknown }) {
  if (text(row.resend_id)) return true;
  const status = text(row.status);
  return status === "sent" || status === "sending";
}

function neonRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

async function sqlQuery<T = Record<string, unknown>>(
  sql: ArSqlFn,
  textSql: string,
  params: unknown[] = []
): Promise<T[]> {
  if (typeof sql !== "function") {
    throw new Error("SQL query interface is not available");
  }
  return neonRows(await sql(textSql, params)) as T[];
}

function canClaimEmail(row: { resend_id?: unknown; attempts?: unknown }) {
  if (row.resend_id != null && String(row.resend_id).trim() !== "") return false;
  return (Number(row.attempts) || 0) < MAX_SEND_ATTEMPTS;
}

export function createPostgresStore(opts?: { sql?: ArSqlFn }): ArStore {
  const sql: ArSqlFn = function (textSql, params) {
    const impl = opts && opts.sql ? opts.sql : (getArSql() as unknown as ArSqlFn);
    return impl(textSql, params);
  };
  let writes = 0;
  return {
    async findTemplate(id: string) {
      return getTemplate(id);
    },
    async findInvoice(id: string) {
      return getInvoice(id);
    },
    async insertEmailLog(input) {
      const existing = await sqlQuery(
        sql,
        "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE invoice_id = $1::uuid LIMIT 1",
        [input.invoice_id]
      );
      if (existing[0]) {
        const current = mapEmail(existing[0]);
        if (emailStatusLocked(current)) return current;
        const rows = await sqlQuery(
          sql,
          "UPDATE public.mcubed_ar_email_log SET to_email = $2::text, status = $3::text, error = $4::text WHERE invoice_id = $1::uuid AND resend_id IS NULL AND status NOT IN ('sent', 'sending') RETURNING " +
            EMAIL_LOG_COLUMNS,
          [input.invoice_id, input.to_email, input.status, input.error || null]
        );
        writes += 1;
        return mapEmail(rows[0] || existing[0]);
      }
      const id = randomUUID();
      const rows = await sqlQuery(
        sql,
        "INSERT INTO public.mcubed_ar_email_log (id, invoice_id, to_email, idempotency_key, status, resend_id, error, attempts, sent_at, delivery_status, delivery_checked_at) VALUES ($1::uuid, $2::uuid, $3::text, $4::text, $5::text, NULL, $6::text, 0, NULL, NULL, NULL) ON CONFLICT (invoice_id) DO UPDATE SET to_email = EXCLUDED.to_email, status = EXCLUDED.status, error = EXCLUDED.error WHERE " +
          UPSERT_GUARD +
          " RETURNING " +
          EMAIL_LOG_COLUMNS,
        [id, input.invoice_id, input.to_email, dbEmailIdempotencyKey(input.invoice_id), input.status, input.error || null]
      );
      writes += 1;
      if (rows[0]) return mapEmail(rows[0]);
      const after = await sqlQuery(
        sql,
        "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE invoice_id = $1::uuid LIMIT 1",
        [input.invoice_id]
      );
      return mapEmail(after[0] || { id: id, invoice_id: input.invoice_id, to_email: input.to_email, status: input.status });
    },
    async findEmailByInvoice(invoiceId: string) {
      const rows = await sqlQuery(
        sql,
        "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE invoice_id = $1::uuid LIMIT 1",
        [invoiceId]
      );
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async findEmailById(id: string) {
      const rows = await sqlQuery(sql, "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE id = $1::uuid", [
        id,
      ]);
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]) {
      const allowed = fromStatuses && fromStatuses.length ? fromStatuses : (["pending", "failed"] as ArEmailStatus[]);
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET status = 'sending', attempts = attempts + 1, delivery_checked_at = now() WHERE id = $1::uuid AND status = ANY($2::text[]) AND resend_id IS NULL AND attempts < " +
          MAX_SEND_ATTEMPTS +
          " RETURNING " +
          EMAIL_LOG_COLUMNS,
        [id, allowed]
      );
      if (!rows[0]) return null;
      writes += 1;
      return mapEmail(rows[0]);
    },
    async markEmailSent(input) {
      const sentAt = isoStamp(input.sentAt) || new Date().toISOString();
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET status = 'sent', resend_id = $2::text, sent_at = $3::timestamptz, error = $4::text WHERE id = $1::uuid AND (resend_id IS NULL OR resend_id = $2::text) RETURNING " +
          EMAIL_LOG_COLUMNS,
        [input.id, input.resendId, sentAt, input.error || null]
      );
      writes += 1;
      if (rows[0]) return mapEmail(rows[0]);
      return {
        id: input.id,
        invoice_id: "",
        to_email: "",
        idempotency_key: "",
        status: "sent",
        resend_id: input.resendId,
        error: input.error || null,
        attempts: 0,
        sent_at: sentAt,
        delivery_status: null,
        delivery_checked_at: null,
      };
    },
    async saveEmailLog(row: ArEmailLog) {
      const current = await sqlQuery(
        sql,
        "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE id = $1::uuid",
        [row.id]
      );
      const existing = current[0] ? mapEmail(current[0]) : null;
      const next = keepAcceptedSend(row, existing);
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET status = $2::text, resend_id = $3::text, error = $4::text, attempts = $5::integer, sent_at = $6::timestamptz, delivery_status = $7::text, delivery_checked_at = $8::timestamptz WHERE id = $1::uuid AND status <> 'sent' AND (resend_id IS NULL OR $3::text IS NOT NULL) RETURNING " +
          EMAIL_LOG_COLUMNS,
        [
          next.id,
          next.status,
          next.resend_id,
          next.error,
          next.attempts,
          isoStamp(next.sent_at),
          next.delivery_status,
          isoStamp(next.delivery_checked_at),
        ]
      );
      writes += 1;
      if (rows[0]) return mapEmail(rows[0]);
      return existing ? keepAcceptedSend(next, existing) : keepAcceptedSend(next);
    },
    async updateDeliveryStatus(input) {
      const checked = isoStamp(input.deliveryCheckedAt) || new Date().toISOString();
      const nextStatus = terminalDeliveryStatus(input.deliveryStatus);
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET delivery_status = CASE WHEN delivery_status IN ('delivered', 'bounced', 'failed', 'complained') THEN delivery_status ELSE $2::text END, delivery_checked_at = $3::timestamptz WHERE id = $1::uuid AND resend_id IS NOT NULL RETURNING " +
          EMAIL_LOG_COLUMNS,
        [input.id, nextStatus || input.deliveryStatus, checked]
      );
      if (rows[0]) {
        writes += 1;
        return mapEmail(rows[0]);
      }
      const current = await sqlQuery(
        sql,
        "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE id = $1::uuid",
        [input.id]
      );
      return current[0] ? mapEmail(current[0]) : null;
    },
    async holdEmailLog(id: string, error?: string | null) {
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET status = 'held', error = $2::text WHERE id = $1::uuid AND status <> 'sent' AND resend_id IS NULL RETURNING " +
          EMAIL_LOG_COLUMNS,
        [id, error || HELD_CPO_LABEL]
      );
      if (!rows[0]) {
        const current = await sqlQuery(
          sql,
          "SELECT " + EMAIL_LOG_COLUMNS + " FROM public.mcubed_ar_email_log WHERE id = $1::uuid",
          [id]
        );
        return current[0] ? mapEmail(current[0]) : null;
      }
      writes += 1;
      return mapEmail(rows[0]);
    },
    async cancelEmailsForClosedInvoices() {
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log e SET status = 'held', error = $1::text FROM public.mcubed_ar_invoices i WHERE e.invoice_id = i.id AND i.status <> 'open' AND e.status IN " +
          FORWARD_STATUSES +
          " AND e.resend_id IS NULL RETURNING " +
          emailLogSelect("e"),
        [INVOICE_NOT_OPEN_EMAIL]
      );
      writes += rows.length;
      return rows.map(mapEmail);
    },
    async releaseStuckSending() {
      const rows = await sqlQuery(
        sql,
        "UPDATE public.mcubed_ar_email_log SET status = CASE WHEN attempts >= " +
          MAX_SEND_ATTEMPTS +
          " THEN 'failed' ELSE 'pending' END, error = CASE WHEN attempts >= " +
          MAX_SEND_ATTEMPTS +
          " THEN $1::text ELSE error END WHERE status = 'sending' AND resend_id IS NULL AND COALESCE(delivery_checked_at, created_at) < now() - interval '" +
          STUCK_SEND_AGE_MINUTES +
          " minutes' RETURNING " +
          EMAIL_LOG_COLUMNS,
        [STUCK_SEND_ERROR]
      );
      writes += rows.length;
      return rows.map(mapEmail);
    },
    async listSendableEmails() {
      const rows = await sqlQuery(
        sql,
        "SELECT " +
          emailLogSelect("e") +
          " FROM public.mcubed_ar_email_log e INNER JOIN public.mcubed_ar_invoices i ON i.id = e.invoice_id AND i.status = 'open' WHERE e.status IN ('pending', 'failed') AND e.resend_id IS NULL AND e.attempts < " +
          MAX_SEND_ATTEMPTS +
          " ORDER BY e.id"
      );
      return rows.map(mapEmail);
    },
    async listDeliveryRefreshBatch(limit: number) {
      const rows = await sqlQuery(
        sql,
        "SELECT " +
          EMAIL_LOG_COLUMNS +
          " FROM public.mcubed_ar_email_log WHERE resend_id IS NOT NULL AND (delivery_status IS NULL OR delivery_status NOT IN ('delivered', 'bounced', 'failed', 'complained')) ORDER BY delivery_checked_at NULLS FIRST, id LIMIT $1::integer",
        [limit]
      );
      return rows.map(mapEmail);
    },
    writeCount() {
      return writes;
    },
  };
}

function cloneEmail(row: ArEmailLog): ArEmailLog {
  return { ...row };
}

function memoryInvoice(row: Record<string, unknown>): InvoiceRow {
  return mapInvoice(row);
}

function memoryInvoiceStatus(memory: MemoryArStore, invoiceId: string) {
  for (let i = 0; i < memory.invoices.length; i++) {
    if (String(memory.invoices[i].id) === invoiceId) return text(memory.invoices[i].status) || "open";
  }
  return "";
}

export function createHarnessStore(memory: MemoryArStore): ArStore & { memory: MemoryArStore } {
  let writes = 0;
  const store: ArStore & { memory: MemoryArStore } = {
    memory: memory,
    async findTemplate(id: string) {
      return getTemplate(id);
    },
    async findInvoice(id: string) {
      for (let i = 0; i < memory.invoices.length; i++) {
        if (String(memory.invoices[i].id) === id) return memoryInvoice(memory.invoices[i]);
      }
      return null;
    },
    async insertEmailLog(input) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].invoice_id) !== input.invoice_id) continue;
        if (emailStatusLocked(memory.emailLog[i])) return mapEmail(memory.emailLog[i]);
        memory.emailLog[i].to_email = input.to_email;
        memory.emailLog[i].status = input.status;
        memory.emailLog[i].error = input.error || (input.status === "held" ? HELD_CPO_LABEL : null);
        writes += 1;
        return mapEmail(memory.emailLog[i]);
      }
      const row = {
        id: randomUUID(),
        invoice_id: input.invoice_id,
        to_email: input.to_email,
        idempotency_key: dbEmailIdempotencyKey(input.invoice_id),
        status: input.status,
        resend_id: null,
        error: input.error || (input.status === "held" ? HELD_CPO_LABEL : null),
        attempts: 0,
        sent_at: null,
        delivery_status: null,
        delivery_checked_at: null,
      };
      memory.emailLog.push(row);
      writes += 1;
      return mapEmail(row);
    },
    async findEmailByInvoice(invoiceId: string) {
      for (let i = memory.emailLog.length - 1; i >= 0; i--) {
        if (String(memory.emailLog[i].invoice_id) === invoiceId) return mapEmail(memory.emailLog[i]);
      }
      return null;
    },
    async findEmailById(id: string) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) === id) return mapEmail(memory.emailLog[i]);
      }
      return null;
    },
    async claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]) {
      const allowed = fromStatuses && fromStatuses.length ? fromStatuses : (["pending", "failed"] as ArEmailStatus[]);
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = memory.emailLog[i];
        if (String(row.id) !== id) continue;
        if (allowed.indexOf(text(row.status) as ArEmailStatus) < 0) return null;
        if (!canClaimEmail(row)) return null;
        row.status = "sending";
        row.attempts = (Number(row.attempts) || 0) + 1;
        row.delivery_checked_at = new Date().toISOString();
        writes += 1;
        return mapEmail(row);
      }
      return null;
    },
    async markEmailSent(input) {
      const sentAt = isoStamp(input.sentAt) || new Date().toISOString();
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) !== input.id) continue;
        memory.emailLog[i].status = "sent";
        memory.emailLog[i].resend_id = input.resendId;
        memory.emailLog[i].sent_at = sentAt;
        memory.emailLog[i].error = input.error || null;
        writes += 1;
        return mapEmail(memory.emailLog[i]);
      }
      const row: ArEmailLog = {
        id: input.id,
        invoice_id: "",
        to_email: "",
        idempotency_key: "",
        status: "sent",
        resend_id: input.resendId,
        error: input.error || null,
        attempts: 0,
        sent_at: sentAt,
        delivery_status: null,
        delivery_checked_at: null,
      };
      memory.emailLog.push({ ...row });
      writes += 1;
      return mapEmail(memory.emailLog[memory.emailLog.length - 1]);
    },
    async saveEmailLog(row: ArEmailLog) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) !== row.id) continue;
        const existing = mapEmail(memory.emailLog[i]);
        if (existing.status === "sent") {
          return keepAcceptedSend(row, existing);
        }
        const next = keepAcceptedSend(row, existing);
        memory.emailLog[i] = {
          ...memory.emailLog[i],
          status: next.status,
          resend_id: next.resend_id,
          error: next.error,
          attempts: next.attempts,
          sent_at: isoStamp(next.sent_at),
          delivery_status: next.delivery_status,
          delivery_checked_at: isoStamp(next.delivery_checked_at),
          to_email: next.to_email,
        };
        writes += 1;
        return mapEmail(memory.emailLog[i]);
      }
      const next = keepAcceptedSend(row);
      memory.emailLog.push({ ...next, sent_at: isoStamp(next.sent_at), delivery_checked_at: isoStamp(next.delivery_checked_at) });
      writes += 1;
      return mapEmail(memory.emailLog[memory.emailLog.length - 1]);
    },
    async updateDeliveryStatus(input) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) !== input.id) continue;
        const existing = mapEmail(memory.emailLog[i]);
        if (!existing.resend_id) return existing;
        const checked = isoStamp(input.deliveryCheckedAt) || new Date().toISOString();
        if (!isTerminalDelivery(existing.delivery_status)) {
          const nextStatus = terminalDeliveryStatus(input.deliveryStatus);
          if (nextStatus) memory.emailLog[i].delivery_status = nextStatus;
          else if (input.deliveryStatus) memory.emailLog[i].delivery_status = text(input.deliveryStatus);
        }
        memory.emailLog[i].delivery_checked_at = checked;
        writes += 1;
        return mapEmail(memory.emailLog[i]);
      }
      return null;
    },
    async holdEmailLog(id: string, error?: string | null) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) !== id) continue;
        if (text(memory.emailLog[i].status) === "sent" || text(memory.emailLog[i].resend_id)) {
          return mapEmail(memory.emailLog[i]);
        }
        memory.emailLog[i].status = "held";
        memory.emailLog[i].error = error || HELD_CPO_LABEL;
        writes += 1;
        return mapEmail(memory.emailLog[i]);
      }
      return null;
    },
    async cancelEmailsForClosedInvoices() {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = memory.emailLog[i];
        const status = text(row.status);
        if (status !== "pending" && status !== "failed" && status !== "sending") continue;
        if (text(row.resend_id)) continue;
        const invoiceStatus = memoryInvoiceStatus(memory, text(row.invoice_id));
        if (!invoiceStatus || invoiceStatus === "open") continue;
        row.status = "held";
        row.error = INVOICE_NOT_OPEN_EMAIL;
        writes += 1;
        out.push(mapEmail(row));
      }
      return out;
    },
    async releaseStuckSending() {
      const out: ArEmailLog[] = [];
      const cutoff = Date.now() - STUCK_SEND_AGE_MINUTES * 60 * 1000;
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = memory.emailLog[i];
        if (text(row.status) !== "sending") continue;
        if (text(row.resend_id)) continue;
        const stamped = isoStamp(row.delivery_checked_at) || isoStamp(row.created_at);
        if (stamped) {
          const at = new Date(stamped).getTime();
          if (!Number.isNaN(at) && at > cutoff) continue;
        }
        const attempts = Number(row.attempts) || 0;
        if (attempts >= MAX_SEND_ATTEMPTS) {
          row.status = "failed";
          row.error = STUCK_SEND_ERROR;
        } else {
          row.status = "pending";
        }
        writes += 1;
        out.push(mapEmail(row));
      }
      return out;
    },
    async listSendableEmails() {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = memory.emailLog[i];
        const status = text(row.status);
        if (status !== "pending" && status !== "failed") continue;
        if (!canClaimEmail(row)) continue;
        if (memoryInvoiceStatus(memory, text(row.invoice_id)) !== "open") continue;
        out.push(mapEmail(row));
      }
      return out;
    },
    async listDeliveryRefreshBatch(limit: number) {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = mapEmail(memory.emailLog[i]);
        if (!row.resend_id) continue;
        if (isTerminalDelivery(row.delivery_status)) continue;
        out.push(row);
        if (out.length >= limit) break;
      }
      return out;
    },
    writeCount() {
      return writes;
    },
  };
  return store;
}
