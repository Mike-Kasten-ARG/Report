import { MCUBED_AR_COUNTER_ID } from "./types";
import type { ArSql } from "./sql";

export class UniqueViolation extends Error {
  code = "23505";
  constructor(constraint: string) {
    super('duplicate key value violates unique constraint "' + constraint + '"');
    this.name = "UniqueViolation";
  }
}

export type MemoryArStore = {
  ledger: Record<string, unknown>[];
  audit: Record<string, unknown>[];
  payables: Record<string, unknown>[];
  templates: Record<string, unknown>[];
  invoices: Record<string, unknown>[];
  emailLog: Record<string, unknown>[];
  counter: { id: string; next_no: number };
  tenants: Record<string, unknown>[];
};

function nowIso() {
  return new Date().toISOString();
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isoDay(value: unknown): string {
  const raw = String(value == null ? "" : value);
  return raw.slice(0, 10);
}

function num(value: unknown): number {
  return Number(value == null ? 0 : value);
}

function cmpPair(aAt: string, aId: string, bAt: string, bId: string): number {
  if (aAt < bAt) return -1;
  if (aAt > bAt) return 1;
  if (aId < bId) return -1;
  if (aId > bId) return 1;
  return 0;
}

export function createMemoryArStore(): MemoryArStore {
  return {
    ledger: [],
    audit: [],
    payables: [],
    templates: [],
    invoices: [],
    emailLog: [],
    counter: { id: MCUBED_AR_COUNTER_ID, next_no: 1 },
    tenants: [{ id: "11111111-1111-1111-1111-111111111111", name: "Y&B", active: true }],
  };
}

export function createMemoryArSql(store: MemoryArStore = createMemoryArStore()): ArSql {
  function sumLedger() {
    let n = 0;
    for (let i = 0; i < store.ledger.length; i++) n += num(store.ledger[i].amount_cents);
    return n;
  }

  function findInvoice(id: string) {
    for (let i = 0; i < store.invoices.length; i++) {
      if (String(store.invoices[i].id) === id) return store.invoices[i];
    }
    return null;
  }

  function findPayable(id: string) {
    for (let i = 0; i < store.payables.length; i++) {
      if (String(store.payables[i].id) === id) return store.payables[i];
    }
    return null;
  }

  function findTemplate(id: string) {
    for (let i = 0; i < store.templates.length; i++) {
      if (String(store.templates[i].id) === id) return store.templates[i];
    }
    return null;
  }

  function emailForInvoice(invoiceId: string) {
    for (let i = 0; i < store.emailLog.length; i++) {
      if (String(store.emailLog[i].invoice_id) === invoiceId) return store.emailLog[i];
    }
    return null;
  }

  function invoiceWithEmail(inv: Record<string, unknown>) {
    const email = emailForInvoice(String(inv.id));
    return {
      ...inv,
      email_status: email ? email.status : null,
      delivery_status: email ? email.delivery_status : null,
      resend_id: email ? email.resend_id : null,
      to_email: email ? email.to_email : null,
      sent_at: email ? email.sent_at : null,
      email_error: email ? email.error : null,
    };
  }

  function handle(query: string, values: unknown[]): Record<string, unknown>[] {
    const q = query.replace(/\s+/g, " ");

    if (q.indexOf("pg_advisory_xact_lock") >= 0) {
      return [{}];
    }

    if (q.indexOf("FOR UPDATE") >= 0) {
      const row = findTemplate(text(values[0]));
      return row ? [{ id: row.id }] : [];
    }

    if (q.indexOf("WITH existing AS") >= 0 || q.indexOf("ON CONFLICT (template_id, period_start)") >= 0) {
      const templateId = text(values[0]);
      const periodStart = isoDay(values[1]);
      let exists = false;
      for (let i = 0; i < store.invoices.length; i++) {
        const row = store.invoices[i];
        if (String(row.template_id) === templateId && isoDay(row.period_start) === periodStart) {
          exists = true;
          break;
        }
      }
      if (exists) return [];
      const claimed = store.counter.next_no;
      store.counter.next_no += 1;
      const invoiceId = text(values[3]);
      const tenantId = values[4] == null ? null : text(values[4]);
      const customerName = text(values[5]);
      const customerKey = text(values[6]);
      const amountCents = num(values[7]);
      const invoiceDate = isoDay(values[8]);
      const periodEnd = isoDay(values[10]);
      const createdBy = values[12] == null ? null : text(values[12]);
      const emailId = text(values[13]);
      const toEmail = text(values[14]);
      const emailStatus = text(values[15]) || "held";
      const inv = {
        id: invoiceId,
        source: "template",
        tenant_id: tenantId,
        customer_name: customerName,
        customer_key: customerKey,
        mcbi_number: "MCBI-" + String(claimed).padStart(6, "0"),
        external_inv_no: null,
        amount_cents: amountCents,
        invoice_date: invoiceDate,
        period_start: periodStart,
        period_end: periodEnd,
        template_id: templateId,
        status: "open",
        paid_date: null,
        paid_ledger_id: null,
        voided_at: null,
        voided_by: null,
        void_reason: null,
        created_by: createdBy,
        created_at: nowIso(),
      };
      store.invoices.push(inv);
      store.emailLog.push({
        id: emailId,
        invoice_id: invoiceId,
        to_email: toEmail,
        idempotency_key: invoiceId,
        status: emailStatus,
        resend_id: null,
        error: null,
        attempts: 0,
        sent_at: null,
        delivery_status: null,
        delivery_checked_at: null,
        created_at: nowIso(),
      });
      return [invoiceWithEmail(inv)];
    }

    if (q.indexOf("WITH bal AS") >= 0 && q.indexOf("mcubed_ar_balance_audit") >= 0) {
      const ledgerId = text(values[0]);
      const newCents = num(values[1]);
      const auditId = text(values[2]);
      const effectiveDate = isoDay(values[3]);
      const note = text(values[4]);
      const userId = text(values[5]);
      const username = text(values[values.length - 1]);
      const oldCents = sumLedger();
      const delta = newCents - oldCents;
      const createdAt = nowIso();
      store.ledger.push({
        id: ledgerId,
        entry_type: "adjustment",
        amount_cents: delta,
        ref_table: "mcubed_ar_balance_audit",
        ref_id: auditId,
        effective_date: effectiveDate,
        memo: note,
        created_by: userId,
        created_at: createdAt,
      });
      store.audit.push({
        id: auditId,
        old_cents: oldCents,
        new_cents: newCents,
        delta_cents: delta,
        note: note,
        user_id: userId,
        username: username,
        created_at: createdAt,
        ledger_id: ledgerId,
      });
      return [{ audit_id: auditId, balance_cents: newCents }];
    }

    if (q.indexOf("WITH pay AS") >= 0) {
      const payableId = text(values[0]);
      const paidDate = isoDay(values[1]);
      const payee = text(values[2]);
      const amountCents = num(values[3]);
      const memo = values[4] == null ? null : text(values[4]);
      const userId = text(values[5]);
      const ledgerId = text(values[6]);
      const createdAt = nowIso();
      const pay = {
        id: payableId,
        paid_date: paidDate,
        payee: payee,
        amount_cents: amountCents,
        memo: memo,
        voided_at: null,
        voided_by: null,
        void_reason: null,
        created_by: userId,
        created_at: createdAt,
      };
      store.payables.push(pay);
      store.ledger.push({
        id: ledgerId,
        entry_type: "payable",
        amount_cents: -amountCents,
        ref_table: "mcubed_ar_payables",
        ref_id: payableId,
        effective_date: paidDate,
        memo: memo,
        created_by: userId,
        created_at: createdAt,
      });
      return [pay];
    }

    if (q.indexOf("payable_void") >= 0) {
      const userId = text(values[0]);
      const reason = text(values[1]);
      const payableId = text(values[2]);
      const ledgerId = text(values[3]);
      const current = findPayable(payableId);
      if (!current || current.voided_at) return [];
      current.voided_at = nowIso();
      current.voided_by = userId;
      current.void_reason = reason;
      store.ledger.push({
        id: ledgerId,
        entry_type: "payable_void",
        amount_cents: num(current.amount_cents),
        ref_table: "mcubed_ar_payables",
        ref_id: payableId,
        effective_date: current.paid_date,
        memo: reason,
        created_by: userId,
        created_at: nowIso(),
      });
      return [current];
    }

    if (q.indexOf("invoice_paid") >= 0 && q.indexOf("WITH upd AS") >= 0) {
      const paidDate = isoDay(values[0]);
      const ledgerId = text(values[1]);
      const invoiceId = text(values[2]);
      const userId = text(values[5]);
      const current = findInvoice(invoiceId);
      if (!current || current.status !== "open") return [];
      current.status = "paid";
      current.paid_date = paidDate;
      current.paid_ledger_id = ledgerId;
      store.ledger.push({
        id: ledgerId,
        entry_type: "invoice_paid",
        amount_cents: num(current.amount_cents),
        ref_table: "mcubed_ar_invoices",
        ref_id: invoiceId,
        effective_date: paidDate,
        memo: "Invoice paid",
        created_by: userId,
        created_at: nowIso(),
      });
      return [current];
    }

    if (q.indexOf("invoice_unpaid") >= 0 && q.indexOf("WITH upd AS") >= 0) {
      const invoiceId = text(values[0]);
      const ledgerId = text(values[1]);
      const userId = text(values[2]);
      const current = findInvoice(invoiceId);
      if (!current || current.status !== "paid") return [];
      store.ledger.push({
        id: ledgerId,
        entry_type: "invoice_unpaid",
        amount_cents: -num(current.amount_cents),
        ref_table: "mcubed_ar_invoices",
        ref_id: invoiceId,
        effective_date: current.paid_date,
        memo: "Invoice unpaid",
        created_by: userId,
        created_at: nowIso(),
      });
      current.status = "open";
      current.paid_date = null;
      current.paid_ledger_id = null;
      return [{ id: invoiceId }];
    }

    if (q.indexOf("SET status = 'void'") >= 0) {
      const reason = text(values[0]);
      const userId = text(values[1]);
      const invoiceId = text(values[2]);
      const current = findInvoice(invoiceId);
      if (!current || current.status !== "open") return [];
      current.status = "void";
      current.void_reason = reason;
      current.voided_by = userId;
      current.voided_at = nowIso();
      return [{ id: invoiceId }];
    }

    if (q.indexOf("INSERT INTO public.mcubed_ar_invoices") >= 0 && q.indexOf("'manual'") >= 0) {
      const id = text(values[0]);
      const tenantId = values[1] == null ? null : text(values[1]);
      const customerName = text(values[2]);
      const customerKey = text(values[3]);
      const externalInvNo = text(values[4]);
      const amountCents = num(values[5]);
      const invoiceDate = isoDay(values[6]);
      const createdBy = text(values[7]);
      for (let i = 0; i < store.invoices.length; i++) {
        const row = store.invoices[i];
        if (
          row.source === "manual" &&
          String(row.customer_key) === customerKey &&
          String(row.external_inv_no || "").toLowerCase() === externalInvNo.toLowerCase()
        ) {
          throw new UniqueViolation("mcubed_ar_invoices_manual_ext_uidx");
        }
      }
      const inv = {
        id,
        source: "manual",
        tenant_id: tenantId,
        customer_name: customerName,
        customer_key: customerKey,
        mcbi_number: null,
        external_inv_no: externalInvNo,
        amount_cents: amountCents,
        invoice_date: invoiceDate,
        period_start: null,
        period_end: null,
        template_id: null,
        status: "open",
        paid_date: null,
        paid_ledger_id: null,
        voided_at: null,
        voided_by: null,
        void_reason: null,
        created_by: createdBy,
        created_at: nowIso(),
      };
      store.invoices.push(inv);
      return [inv];
    }

    if (q.indexOf("INSERT INTO public.mcubed_ar_templates") >= 0) {
      const row = {
        id: text(values[0]),
        tenant_id: values[1] == null ? null : text(values[1]),
        customer_name: text(values[2]),
        cycle: text(values[3]),
        amount_cents: num(values[4]),
        recipient_email: text(values[5]),
        start_date: isoDay(values[6]),
        anchor_day: num(values[7]),
        auto_send: !!values[8],
        active: true,
        paused_at: null,
        resumed_at: null,
        created_by: values[9] == null ? null : text(values[9]),
        created_at: nowIso(),
      };
      store.templates.push(row);
      return [row];
    }

    if (q.indexOf("UPDATE public.mcubed_ar_templates") >= 0) {
      const id = text(values[values.length - 1]);
      const row = findTemplate(id);
      if (!row) return [];
      row.tenant_id = values[0] == null ? null : text(values[0]);
      row.customer_name = text(values[1]);
      row.cycle = text(values[2]);
      row.amount_cents = num(values[3]);
      row.recipient_email = text(values[4]);
      row.start_date = isoDay(values[5]);
      row.anchor_day = num(values[6]);
      row.auto_send = !!values[7];
      row.active = !!values[8];
      row.paused_at = values[9];
      row.resumed_at = values[10] == null ? null : isoDay(values[10]);
      return [row];
    }

    if (q.indexOf("UPDATE public.mcubed_ar_invoice_counter") >= 0) {
      const claimed = store.counter.next_no;
      store.counter.next_no += 1;
      return [{ claimed }];
    }

    if (q.indexOf("FROM public.mcubed_ar_invoice_counter") >= 0) {
      return [{ next_no: store.counter.next_no }];
    }

    if (q.indexOf("COUNT(*)") >= 0 && q.indexOf("mcubed_ar_email_log") >= 0) {
      const invoiceId = text(values[0]);
      let n = 0;
      for (let i = 0; i < store.emailLog.length; i++) {
        if (String(store.emailLog[i].invoice_id) === invoiceId) n += 1;
      }
      return [{ n }];
    }

    if (q.indexOf("FROM public.tenants") >= 0 && q.indexOf("WHERE id =") >= 0) {
      const id = text(values[0]);
      for (let i = 0; i < store.tenants.length; i++) {
        if (store.tenants[i].deleted_at) continue;
        if (String(store.tenants[i].id) === id) {
          return [{ id: store.tenants[i].id, name: store.tenants[i].name }];
        }
      }
      return [];
    }

    if (q.indexOf("FROM public.tenants") >= 0) {
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < store.tenants.length; i++) {
        if (store.tenants[i].active === false) continue;
        if (store.tenants[i].deleted_at) continue;
        out.push({ id: store.tenants[i].id, name: store.tenants[i].name });
      }
      return out;
    }

    if (q.indexOf("WITH numbered AS") >= 0) {
      const chrono = store.ledger.slice().sort(function (a, b) {
        return cmpPair(String(a.created_at), String(a.id), String(b.created_at), String(b.id));
      });
      let run = 0;
      const numbered: Record<string, unknown>[] = chrono.map(function (row) {
        run += num(row.amount_cents);
        return { ...row, running_balance_cents: run, created_at_key: String(row.created_at) };
      });
      numbered.sort(function (a, b) {
        return -cmpPair(String(a.created_at), String(a.id), String(b.created_at), String(b.id));
      });
      let filtered = numbered;
      if (q.indexOf("(created_at_key") >= 0 && q.indexOf(") <") >= 0) {
        const cAt = String(values[0] || "");
        const cId = text(values[1]);
        filtered = numbered.filter(function (row) {
          return cmpPair(String(row.created_at_key || row.created_at), String(row.id), cAt, cId) < 0;
        });
        const limit = num(values[2]);
        return filtered.slice(0, limit || filtered.length);
      }
      const limit = num(values[0]);
      return filtered.slice(0, limit || filtered.length);
    }

    if (q.indexOf("SUM(amount_cents)") >= 0 && q.indexOf("mcubed_ar_ledger") >= 0 && q.indexOf("invoice_paid") >= 0) {
      const start = isoDay(values[0]);
      const end = isoDay(values[1]);
      let n = 0;
      for (let i = 0; i < store.ledger.length; i++) {
        const row = store.ledger[i];
        const t = String(row.entry_type);
        const d = isoDay(row.effective_date);
        if ((t === "invoice_paid" || t === "invoice_unpaid") && d >= start && d <= end) n += num(row.amount_cents);
      }
      return [{ paid_mtd_cents: n }];
    }

    if (q.indexOf("SUM(amount_cents)") >= 0 && q.indexOf("mcubed_ar_payables") >= 0) {
      const start = isoDay(values[0]);
      const end = isoDay(values[1]);
      let n = 0;
      for (let i = 0; i < store.payables.length; i++) {
        const row = store.payables[i];
        const d = isoDay(row.paid_date);
        if (!row.voided_at && d >= start && d <= end) n += num(row.amount_cents);
      }
      return [{ payables_mtd_cents: n }];
    }

    if (q.indexOf("COUNT(*)") >= 0 && q.indexOf("mcubed_ar_invoices") >= 0 && q.indexOf("status = 'open'") >= 0) {
      let n = 0;
      let total = 0;
      for (let i = 0; i < store.invoices.length; i++) {
        if (store.invoices[i].status === "open") {
          n += 1;
          total += num(store.invoices[i].amount_cents);
        }
      }
      return [{ n, total_cents: total }];
    }

    if (q.indexOf("SUM(amount_cents)") >= 0 && q.indexOf("mcubed_ar_ledger") >= 0) {
      return [{ balance_cents: sumLedger() }];
    }

    if (q.indexOf("FROM public.mcubed_ar_balance_audit") >= 0) {
      return store.audit.slice().sort(function (a, b) {
        return String(b.created_at).localeCompare(String(a.created_at));
      });
    }

    if (q.indexOf("FROM public.mcubed_ar_payables") >= 0 && q.indexOf("WHERE id =") >= 0) {
      const row = findPayable(text(values[0]));
      return row ? [row] : [];
    }

    if (q.indexOf("FROM public.mcubed_ar_payables") >= 0) {
      return store.payables.slice();
    }

    if (q.indexOf("LEFT JOIN public.mcubed_ar_email_log") >= 0 && q.indexOf("WHERE i.id =") >= 0) {
      const row = findInvoice(text(values[0]));
      return row ? [invoiceWithEmail(row)] : [];
    }

    if (q.indexOf("LEFT JOIN public.mcubed_ar_email_log") >= 0) {
      return store.invoices.map(invoiceWithEmail);
    }

    if (q.indexOf("FROM public.mcubed_ar_invoices") >= 0 && q.indexOf("template_id =") >= 0 && q.indexOf("period_start =") >= 0) {
      const tid = text(values[0]);
      const period = isoDay(values[1]);
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < store.invoices.length; i++) {
        const row = store.invoices[i];
        if (String(row.template_id) === tid && isoDay(row.period_start) === period) out.push({ id: row.id });
      }
      return out;
    }

    if (q.indexOf("FROM public.mcubed_ar_invoices") >= 0 && q.indexOf("WHERE template_id =") >= 0) {
      const tid = text(values[0]);
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < store.invoices.length; i++) {
        const row = store.invoices[i];
        if (String(row.template_id) === tid) out.push(row);
      }
      out.sort(function (a, b) {
        return isoDay(b.period_start).localeCompare(isoDay(a.period_start));
      });
      return out;
    }

    if (q.indexOf("FROM public.mcubed_ar_invoices") >= 0 && q.indexOf("source = 'template'") >= 0) {
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < store.invoices.length; i++) {
        if (store.invoices[i].source === "template") out.push(store.invoices[i]);
      }
      out.sort(function (a, b) {
        const tid = String(a.template_id).localeCompare(String(b.template_id));
        if (tid !== 0) return tid;
        return isoDay(b.period_start).localeCompare(isoDay(a.period_start));
      });
      return out;
    }

    if (q.indexOf("FROM public.mcubed_ar_templates") >= 0 && q.indexOf("WHERE id =") >= 0) {
      const row = findTemplate(text(values[0]));
      return row ? [row] : [];
    }

    if (q.indexOf("FROM public.mcubed_ar_templates") >= 0) {
      return store.templates.slice();
    }

    return [];
  }

  function sql(stringsOrText: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof stringsOrText === "string") {
      const params = values.length === 1 && Array.isArray(values[0]) ? (values[0] as unknown[]) : values;
      return Promise.resolve(handle(stringsOrText, params));
    }
    const query = String.raw({ raw: stringsOrText });
    return Promise.resolve(handle(query, values));
  }

  (sql as ArSql).transaction = async function (queries) {
    const list = typeof queries === "function" ? queries(sql as ArSql) : queries;
    const out: unknown[] = [];
    for (let i = 0; i < (list as unknown[]).length; i++) {
      out.push(await (list as Promise<unknown>[])[i]);
    }
    return out;
  };

  return sql as ArSql;
}
