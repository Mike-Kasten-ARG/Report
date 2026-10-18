import { randomUUID } from "crypto";
import { getInvoice, getTemplate, mapInvoice, type InvoiceRow, type TemplateRow } from "../mcubedAr";
import { getSql } from "../db";
import type { MemoryArStore } from "../mcubedAr/testHarness";
import {
  HELD_CPO_LABEL,
  MAX_SEND_ATTEMPTS,
  emailIdempotencyKey,
  isoStamp,
  isTerminalDelivery,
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
  listSendableEmails(): Promise<ArEmailLog[]>;
  listDeliveryRefreshBatch(limit: number): Promise<ArEmailLog[]>;
  writeCount(): number;
};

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
    error: row.error == null || row.error === "" ? null : text(row.error),
    attempts: Number(row.attempts) || 0,
    sent_at: isoStamp(row.sent_at),
    delivery_status: row.delivery_status == null || row.delivery_status === "" ? null : text(row.delivery_status),
    delivery_checked_at: isoStamp(row.delivery_checked_at),
  };
}

function keepAcceptedSend(row: ArEmailLog, existing?: ArEmailLog | null): ArEmailLog {
  const resend = text(row.resend_id) || (existing ? text(existing.resend_id) : "");
  if (!resend) return { ...row, sent_at: isoStamp(row.sent_at), delivery_checked_at: isoStamp(row.delivery_checked_at) };
  return {
    ...row,
    resend_id: resend,
    status: "sent",
    sent_at: isoStamp(row.sent_at) || (existing ? existing.sent_at : null),
    delivery_checked_at: isoStamp(row.delivery_checked_at),
  };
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
  const sql = opts && opts.sql ? opts.sql : (getSql() as unknown as ArSqlFn);
  let writes = 0;
  return {
    async findTemplate(id: string) {
      return getTemplate(id);
    },
    async findInvoice(id: string) {
      return getInvoice(id);
    },
    async insertEmailLog(input) {
      const existing = await sqlQuery(sql, "SELECT * FROM mcubed_ar_email_log WHERE invoice_id = $1 LIMIT 1", [
        input.invoice_id,
      ]);
      if (existing[0]) {
        const rows = await sqlQuery(
          sql,
          "UPDATE mcubed_ar_email_log SET to_email = $2, status = $3, error = $4 WHERE invoice_id = $1 RETURNING *",
          [input.invoice_id, input.to_email, input.status, input.error || null]
        );
        writes += 1;
        return mapEmail(rows[0] || existing[0]);
      }
      const id = randomUUID();
      const rows = await sqlQuery(
        sql,
        "INSERT INTO mcubed_ar_email_log (id, invoice_id, to_email, idempotency_key, status, resend_id, error, attempts, sent_at, delivery_status, delivery_checked_at) VALUES ($1, $2, $3, $4, $5, NULL, $6, 0, NULL, NULL, NULL) ON CONFLICT (invoice_id) DO UPDATE SET to_email = EXCLUDED.to_email, status = EXCLUDED.status, error = EXCLUDED.error RETURNING *",
        [id, input.invoice_id, input.to_email, emailIdempotencyKey(input.invoice_id), input.status, input.error || null]
      );
      writes += 1;
      return mapEmail(rows[0]);
    },
    async findEmailByInvoice(invoiceId: string) {
      const rows = await sqlQuery(sql, "SELECT * FROM mcubed_ar_email_log WHERE invoice_id = $1 LIMIT 1", [invoiceId]);
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async findEmailById(id: string) {
      const rows = await sqlQuery(sql, "SELECT * FROM mcubed_ar_email_log WHERE id = $1", [id]);
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]) {
      const allowed = fromStatuses && fromStatuses.length ? fromStatuses : (["pending", "failed"] as ArEmailStatus[]);
      const rows = await sqlQuery(
        sql,
        "UPDATE mcubed_ar_email_log SET status = 'sending', attempts = attempts + 1 WHERE id = $1 AND status = ANY($2::text[]) AND resend_id IS NULL AND attempts < " +
          MAX_SEND_ATTEMPTS +
          " RETURNING *",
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
        "UPDATE mcubed_ar_email_log SET status = 'sent', resend_id = $2, sent_at = $3::timestamptz, error = $4 WHERE id = $1 RETURNING *",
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
      const current = await sqlQuery(sql, "SELECT * FROM mcubed_ar_email_log WHERE id = $1", [row.id]);
      const next = keepAcceptedSend(row, current[0] ? mapEmail(current[0]) : null);
      const rows = await sqlQuery(
        sql,
        "UPDATE mcubed_ar_email_log SET status = $2, resend_id = $3, error = $4, attempts = $5, sent_at = $6, delivery_status = $7, delivery_checked_at = $8 WHERE id = $1 RETURNING *",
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
      return rows[0] ? mapEmail(rows[0]) : keepAcceptedSend(next);
    },
    async listSendableEmails() {
      const rows = await sqlQuery(
        sql,
        "SELECT * FROM mcubed_ar_email_log WHERE status IN ('pending', 'failed') AND resend_id IS NULL AND attempts < " +
          MAX_SEND_ATTEMPTS +
          " ORDER BY id"
      );
      return rows.map(mapEmail);
    },
    async listDeliveryRefreshBatch(limit: number) {
      const rows = await sqlQuery(
        sql,
        "SELECT * FROM mcubed_ar_email_log WHERE resend_id IS NOT NULL AND (delivery_status IS NULL OR delivery_status NOT IN ('delivered', 'bounced', 'failed', 'complained')) ORDER BY delivery_checked_at NULLS FIRST, id LIMIT $1",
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
        idempotency_key: emailIdempotencyKey(input.invoice_id),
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
      return cloneEmail(row);
    },
    async saveEmailLog(row: ArEmailLog) {
      for (let i = 0; i < memory.emailLog.length; i++) {
        if (String(memory.emailLog[i].id) !== row.id) continue;
        const next = keepAcceptedSend(row, mapEmail(memory.emailLog[i]));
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
      return cloneEmail(keepAcceptedSend(next));
    },
    async listSendableEmails() {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < memory.emailLog.length; i++) {
        const row = memory.emailLog[i];
        const status = text(row.status);
        if ((status === "pending" || status === "failed") && canClaimEmail(row)) out.push(mapEmail(row));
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
