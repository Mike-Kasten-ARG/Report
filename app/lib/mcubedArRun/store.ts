import { randomUUID } from "crypto";
import { Pool } from "@neondatabase/serverless";
import { getSql } from "../db";
import { nextInvoiceNumber, type ArSql } from "./prA";
import {
  customerKeyFor,
  emailIdempotencyKey,
  HELD_CPO_LABEL,
  isTerminalDelivery,
  type ArEmailLog,
  type ArEmailStatus,
  type ArInvoice,
  type ArInvoiceStatus,
  type ArTemplate,
  type ArTx,
} from "./types";

function queryToArSql(query: ArTx["query"]): ArSql {
  return async function (strings: TemplateStringsArray, ...values: unknown[]) {
    let textSql = strings[0] || "";
    const params: unknown[] = [];
    for (let i = 0; i < values.length; i++) {
      params.push(values[i]);
      textSql += "$" + (i + 1) + (strings[i + 1] || "");
    }
    return query(textSql, params);
  };
}

export type NewInvoiceDraft = {
  template: ArTemplate;
  period_start: string;
  period_end: string;
  invoice_date: string;
};

export type ArStore = {
  listActiveTemplates(): Promise<ArTemplate[]>;
  findTemplate(id: string): Promise<ArTemplate | null>;
  findInvoice(id: string): Promise<ArInvoice | null>;
  findInvoiceByPeriod(templateId: string, periodStart: string): Promise<ArInvoice | null>;
  insertInvoiceOnConflictDoNothing(draft: NewInvoiceDraft): Promise<ArInvoice | null>;
  insertEmailLog(input: {
    invoice_id: string;
    to_email: string;
    status: ArEmailStatus;
    error?: string | null;
  }): Promise<ArEmailLog>;
  findEmailByInvoice(invoiceId: string): Promise<ArEmailLog | null>;
  findEmailById(id: string): Promise<ArEmailLog | null>;
  claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]): Promise<ArEmailLog | null>;
  saveEmailLog(row: ArEmailLog): Promise<ArEmailLog>;
  listSendableEmails(): Promise<ArEmailLog[]>;
  listDeliveryRefreshBatch(limit: number): Promise<ArEmailLog[]>;
  writeCount(): number;
};

function text(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown) {
  if (value === true || value === 1) return true;
  const s = text(value).toLowerCase();
  return s === "t" || s === "true" || s === "1" || s === "yes" || s === "y";
}

function isoDay(value: unknown) {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return raw;
}

function mapTemplate(row: Record<string, unknown>): ArTemplate {
  return {
    id: text(row.id),
    tenant_id: text(row.tenant_id),
    customer_name: text(row.customer_name),
    cycle: text(row.cycle) === "quarterly" ? "quarterly" : "monthly",
    amount_cents: Number(row.amount_cents) || 0,
    recipient_email: text(row.recipient_email),
    start_date: isoDay(row.start_date),
    anchor_day: Number(row.anchor_day) || 1,
    auto_send: boolish(row.auto_send),
    active: boolish(row.active),
    paused_at: row.paused_at == null || row.paused_at === "" ? null : text(row.paused_at),
  };
}

function mapInvoice(row: Record<string, unknown>): ArInvoice {
  return {
    id: text(row.id),
    source: text(row.source) === "manual" ? "manual" : "template",
    tenant_id: text(row.tenant_id),
    customer_name: text(row.customer_name),
    customer_key: text(row.customer_key),
    mcbi_number: text(row.mcbi_number),
    external_inv_no: row.external_inv_no == null ? null : text(row.external_inv_no),
    amount_cents: Number(row.amount_cents) || 0,
    invoice_date: isoDay(row.invoice_date),
    period_start: isoDay(row.period_start),
    period_end: isoDay(row.period_end),
    template_id: row.template_id == null || row.template_id === "" ? null : text(row.template_id),
    status: (text(row.status) as ArInvoiceStatus) || "open",
    paid_date: row.paid_date == null || row.paid_date === "" ? null : isoDay(row.paid_date),
    paid_ledger_id: row.paid_ledger_id == null ? null : text(row.paid_ledger_id),
  };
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
    sent_at: row.sent_at == null || row.sent_at === "" ? null : text(row.sent_at),
    delivery_status: row.delivery_status == null || row.delivery_status === "" ? null : text(row.delivery_status),
    delivery_checked_at:
      row.delivery_checked_at == null || row.delivery_checked_at === "" ? null : text(row.delivery_checked_at),
  };
}

function neonRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  return [];
}

async function sqlQuery<T = Record<string, unknown>>(textSql: string, params: unknown[] = []): Promise<T[]> {
  const sql = getSql() as unknown as { query?: (q: string, p?: unknown[]) => Promise<unknown> };
  if (typeof sql.query !== "function") {
    throw new Error("SQL query interface is not available");
  }
  return neonRows(await sql.query(textSql, params)) as T[];
}

async function withPgTx<T>(fn: (tx: ArTx) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tx: ArTx = {
      async query<R = Record<string, unknown>>(textSql: string, params?: unknown[]) {
        const res = await client.query(textSql, params || []);
        return (res.rows || []) as R[];
      },
    };
    const out = await fn(tx);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // keep original error
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

export function createPostgresStore(): ArStore {
  let writes = 0;
  return {
    async listActiveTemplates() {
      const rows = await sqlQuery(
        "SELECT id, tenant_id, customer_name, cycle, amount_cents, recipient_email, start_date, anchor_day, auto_send, active, paused_at FROM mcubed_ar_templates WHERE active = true AND paused_at IS NULL"
      );
      return rows.map(mapTemplate);
    },
    async findTemplate(id: string) {
      const rows = await sqlQuery(
        "SELECT id, tenant_id, customer_name, cycle, amount_cents, recipient_email, start_date, anchor_day, auto_send, active, paused_at FROM mcubed_ar_templates WHERE id = $1",
        [id]
      );
      return rows[0] ? mapTemplate(rows[0]) : null;
    },
    async findInvoice(id: string) {
      const rows = await sqlQuery("SELECT * FROM mcubed_ar_invoices WHERE id = $1", [id]);
      return rows[0] ? mapInvoice(rows[0]) : null;
    },
    async findInvoiceByPeriod(templateId: string, periodStart: string) {
      const rows = await sqlQuery(
        "SELECT * FROM mcubed_ar_invoices WHERE template_id = $1 AND period_start = $2",
        [templateId, periodStart]
      );
      return rows[0] ? mapInvoice(rows[0]) : null;
    },
    async insertInvoiceOnConflictDoNothing(draft: NewInvoiceDraft) {
      const template = draft.template;
      return withPgTx(async function (tx) {
        const mcbi = await nextInvoiceNumber(queryToArSql(tx.query));
        const id = randomUUID();
        const rows = await tx.query(
          "INSERT INTO mcubed_ar_invoices (id, source, tenant_id, customer_name, customer_key, mcbi_number, external_inv_no, amount_cents, invoice_date, period_start, period_end, template_id, status, paid_date, paid_ledger_id) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, $10, $11, $12, NULL, NULL) ON CONFLICT (template_id, period_start) DO NOTHING RETURNING *",
          [
            id,
            "template",
            template.tenant_id,
            template.customer_name,
            customerKeyFor(template),
            mcbi,
            template.amount_cents,
            draft.invoice_date,
            draft.period_start,
            draft.period_end,
            template.id,
            "open",
          ]
        );
        if (!rows[0]) return null;
        writes += 1;
        return mapInvoice(rows[0]);
      });
    },
    async insertEmailLog(input) {
      const existing = await sqlQuery("SELECT * FROM mcubed_ar_email_log WHERE invoice_id = $1 LIMIT 1", [input.invoice_id]);
      if (existing[0]) {
        const rows = await sqlQuery(
          "UPDATE mcubed_ar_email_log SET to_email = $2, status = $3, error = $4 WHERE invoice_id = $1 RETURNING *",
          [input.invoice_id, input.to_email, input.status, input.error || null]
        );
        writes += 1;
        return mapEmail(rows[0] || existing[0]);
      }
      const id = randomUUID();
      const rows = await sqlQuery(
        "INSERT INTO mcubed_ar_email_log (id, invoice_id, to_email, idempotency_key, status, resend_id, error, attempts, sent_at, delivery_status, delivery_checked_at) VALUES ($1, $2, $3, $4, $5, NULL, $6, 0, NULL, NULL, NULL) ON CONFLICT (idempotency_key) DO UPDATE SET to_email = EXCLUDED.to_email, status = EXCLUDED.status, error = EXCLUDED.error RETURNING *",
        [id, input.invoice_id, input.to_email, emailIdempotencyKey(input.invoice_id), input.status, input.error || null]
      );
      writes += 1;
      return mapEmail(rows[0]);
    },
    async findEmailByInvoice(invoiceId: string) {
      const rows = await sqlQuery(
        "SELECT * FROM mcubed_ar_email_log WHERE invoice_id = $1 ORDER BY sent_at DESC NULLS LAST",
        [invoiceId]
      );
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async findEmailById(id: string) {
      const rows = await sqlQuery("SELECT * FROM mcubed_ar_email_log WHERE id = $1", [id]);
      return rows[0] ? mapEmail(rows[0]) : null;
    },
    async claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]) {
      const allowed = fromStatuses && fromStatuses.length ? fromStatuses : (["pending", "failed"] as ArEmailStatus[]);
      const rows = await sqlQuery(
        "UPDATE mcubed_ar_email_log SET status = 'sending', attempts = attempts + 1 WHERE id = $1 AND status = ANY($2::text[]) RETURNING *",
        [id, allowed]
      );
      if (!rows[0]) return null;
      writes += 1;
      return mapEmail(rows[0]);
    },
    async saveEmailLog(row: ArEmailLog) {
      const rows = await sqlQuery(
        "UPDATE mcubed_ar_email_log SET status = $2, resend_id = $3, error = $4, attempts = $5, sent_at = $6, delivery_status = $7, delivery_checked_at = $8 WHERE id = $1 RETURNING *",
        [
          row.id,
          row.status,
          row.resend_id,
          row.error,
          row.attempts,
          row.sent_at,
          row.delivery_status,
          row.delivery_checked_at,
        ]
      );
      writes += 1;
      return rows[0] ? mapEmail(rows[0]) : row;
    },
    async listSendableEmails() {
      const rows = await sqlQuery(
        "SELECT * FROM mcubed_ar_email_log WHERE status IN ('pending', 'failed') ORDER BY id"
      );
      return rows.map(mapEmail);
    },
    async listDeliveryRefreshBatch(limit: number) {
      const rows = await sqlQuery(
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

type MemoryState = {
  templates: ArTemplate[];
  invoices: ArInvoice[];
  emails: ArEmailLog[];
  nextNo: number;
  writes: number;
};

function cloneEmail(row: ArEmailLog): ArEmailLog {
  return { ...row };
}

export function createMemoryStore(seed?: {
  templates?: ArTemplate[];
  invoices?: ArInvoice[];
  emails?: ArEmailLog[];
  nextNo?: number;
}): ArStore & { state: MemoryState } {
  const state: MemoryState = {
    templates: seed && seed.templates ? seed.templates.slice() : [],
    invoices: seed && seed.invoices ? seed.invoices.slice() : [],
    emails: seed && seed.emails ? seed.emails.slice() : [],
    nextNo: seed && seed.nextNo != null ? seed.nextNo : 1,
    writes: 0,
  };

  const memoryTx: ArTx = {
    async query<T = Record<string, unknown>>(textSql: string) {
      if (/mcubed_ar_invoice_counter/i.test(textSql)) {
        const claimed = state.nextNo;
        state.nextNo += 1;
        state.writes += 1;
        return [{ claimed: claimed, next_no: state.nextNo }] as T[];
      }
      return [] as T[];
    },
  };

  const store: ArStore & { state: MemoryState } = {
    state: state,
    async listActiveTemplates() {
      return state.templates.filter(function (row) {
        return row.active && !row.paused_at;
      });
    },
    async findTemplate(id: string) {
      for (let i = 0; i < state.templates.length; i++) {
        if (state.templates[i].id === id) return state.templates[i];
      }
      return null;
    },
    async findInvoice(id: string) {
      for (let i = 0; i < state.invoices.length; i++) {
        if (state.invoices[i].id === id) return state.invoices[i];
      }
      return null;
    },
    async findInvoiceByPeriod(templateId: string, periodStart: string) {
      for (let i = 0; i < state.invoices.length; i++) {
        const row = state.invoices[i];
        if (row.template_id === templateId && row.period_start === periodStart) return row;
      }
      return null;
    },
    async insertInvoiceOnConflictDoNothing(draft: NewInvoiceDraft) {
      const existing = await store.findInvoiceByPeriod(draft.template.id, draft.period_start);
      if (existing) return null;
      const mcbi = await nextInvoiceNumber(queryToArSql(memoryTx.query));
      const row: ArInvoice = {
        id: randomUUID(),
        source: "template",
        tenant_id: draft.template.tenant_id,
        customer_name: draft.template.customer_name,
        customer_key: customerKeyFor(draft.template),
        mcbi_number: mcbi,
        external_inv_no: null,
        amount_cents: draft.template.amount_cents,
        invoice_date: draft.invoice_date,
        period_start: draft.period_start,
        period_end: draft.period_end,
        template_id: draft.template.id,
        status: "open",
        paid_date: null,
        paid_ledger_id: null,
      };
      state.invoices.push(row);
      state.writes += 1;
      return row;
    },
    async insertEmailLog(input) {
      for (let i = 0; i < state.emails.length; i++) {
        if (state.emails[i].invoice_id !== input.invoice_id) continue;
        state.emails[i] = {
          ...state.emails[i],
          to_email: input.to_email,
          status: input.status,
          error: input.error || (input.status === "held" ? HELD_CPO_LABEL : null),
        };
        state.writes += 1;
        return cloneEmail(state.emails[i]);
      }
      const row: ArEmailLog = {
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
      state.emails.push(row);
      state.writes += 1;
      return cloneEmail(row);
    },
    async findEmailByInvoice(invoiceId: string) {
      for (let i = state.emails.length - 1; i >= 0; i--) {
        if (state.emails[i].invoice_id === invoiceId) return cloneEmail(state.emails[i]);
      }
      return null;
    },
    async findEmailById(id: string) {
      for (let i = 0; i < state.emails.length; i++) {
        if (state.emails[i].id === id) return cloneEmail(state.emails[i]);
      }
      return null;
    },
    async claimEmailLog(id: string, fromStatuses?: ArEmailStatus[]) {
      const allowed = fromStatuses && fromStatuses.length ? fromStatuses : (["pending", "failed"] as ArEmailStatus[]);
      for (let i = 0; i < state.emails.length; i++) {
        const row = state.emails[i];
        if (row.id !== id) continue;
        if (allowed.indexOf(row.status) < 0) return null;
        row.status = "sending";
        row.attempts += 1;
        state.writes += 1;
        return cloneEmail(row);
      }
      return null;
    },
    async saveEmailLog(row: ArEmailLog) {
      for (let i = 0; i < state.emails.length; i++) {
        if (state.emails[i].id !== row.id) continue;
        state.emails[i] = { ...row };
        state.writes += 1;
        return cloneEmail(state.emails[i]);
      }
      state.emails.push({ ...row });
      state.writes += 1;
      return cloneEmail(row);
    },
    async listSendableEmails() {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < state.emails.length; i++) {
        if (state.emails[i].status === "pending" || state.emails[i].status === "failed") {
          out.push(cloneEmail(state.emails[i]));
        }
      }
      return out;
    },
    async listDeliveryRefreshBatch(limit: number) {
      const out: ArEmailLog[] = [];
      for (let i = 0; i < state.emails.length; i++) {
        const row = state.emails[i];
        if (!row.resend_id) continue;
        if (isTerminalDelivery(row.delivery_status)) continue;
        out.push(cloneEmail(row));
        if (out.length >= limit) break;
      }
      return out;
    },
    writeCount() {
      return state.writes;
    },
  };
  return store;
}
