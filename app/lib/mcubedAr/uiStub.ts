/**
 * STUB (PR C): in-browser sample store used only when `/api/admin/ar/summary`
 * 404s because PR A/B have not merged. Remove after rebasing onto PR A.
 * Nothing here writes to the database or adds API routes.
 */

import { defaultEtDateInput, todayEtIso } from "./dates";
import type {
  ArBalanceAuditRow,
  ArBalancePostResult,
  ArEmailSendResult,
  ArInvoice,
  ArInvoiceEmail,
  ArInvoiceSource,
  ArInvoiceStatus,
  ArLedgerPage,
  ArLedgerRow,
  ArMarkPaidResult,
  ArPayable,
  ArSummary,
  ArTemplate,
  ArTemplateCycle,
  ArTenantOption,
} from "./types";

const STUB_USERNAME = "sample";
const ALLOWLIST_EMAIL = "mike@nipseytech.com";

type StubState = {
  ledger: ArLedgerRow[];
  audit: ArBalanceAuditRow[];
  payables: ArPayable[];
  invoices: ArInvoice[];
  templates: ArTemplate[];
  tenants: ArTenantOption[];
  nextMcbi: number;
};

let seq = 0;
function nid(prefix: string): string {
  seq += 1;
  return prefix + "-" + String(seq).padStart(4, "0");
}

function nowIso(): string {
  return new Date().toISOString();
}

function ymPrefix(iso: string): string {
  return String(iso || "").slice(0, 7);
}

function sendGateFor(email: string): "allowed" | "held" {
  return String(email || "").trim().toLowerCase() === ALLOWLIST_EMAIL ? "allowed" : "held";
}

function displayNumberFor(inv: Pick<ArInvoice, "source" | "mcbiNumber" | "externalInvNo">): string {
  if (inv.source === "template" && inv.mcbiNumber) return inv.mcbiNumber;
  return String(inv.externalInvNo || inv.mcbiNumber || "").trim();
}

function customerKey(tenantId: string | null | undefined, customerName: string): string {
  const tid = String(tenantId || "").trim();
  if (tid) return "t:" + tid;
  return "n:" + String(customerName || "").trim().toLowerCase();
}

function recomputeRunning(rows: ArLedgerRow[]): ArLedgerRow[] {
  let run = 0;
  const out: ArLedgerRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    run += rows[i].amountCents;
    out.push({ ...rows[i], runningBalanceCents: run });
  }
  return out;
}

function balanceOf(state: StubState): number {
  const rows = recomputeRunning(state.ledger);
  if (!rows.length) return 0;
  return rows[rows.length - 1].runningBalanceCents;
}

function mtdIso(now = new Date()): { start: string; today: string } {
  const today = todayEtIso(now);
  return { start: today.slice(0, 8) + "01", today: today };
}

function seedState(): StubState {
  const today = defaultEtDateInput();
  const openingId = nid("led");
  const payableId = nid("pay");
  const payableLed = nid("led");
  const invoiceTpl = nid("inv");
  const invoiceMan = nid("inv");
  const tplMg = nid("tpl");
  const tplHeld = nid("tpl");
  const auditId = nid("aud");
  const paidInv = nid("inv");
  const paidLed = nid("led");

  const tenants: ArTenantOption[] = [
    { id: "tenant-mg", name: "MG" },
    { id: "tenant-yb", name: "Y&B" },
  ];

  const ledger: ArLedgerRow[] = recomputeRunning([
    {
      id: openingId,
      entryType: "opening",
      amountCents: 5000000,
      runningBalanceCents: 0,
      effectiveDate: "2026-10-01",
      memo: "Opening balance",
      refTable: null,
      refId: null,
      createdBy: STUB_USERNAME,
      createdAt: "2026-10-01T14:00:00.000Z",
    },
    {
      id: payableLed,
      entryType: "payable",
      amountCents: -18500,
      runningBalanceCents: 0,
      effectiveDate: "2026-10-12",
      memo: "Office supplies",
      refTable: "mcubed_ar_payables",
      refId: payableId,
      createdBy: STUB_USERNAME,
      createdAt: "2026-10-12T15:10:00.000Z",
    },
    {
      id: paidLed,
      entryType: "invoice_paid",
      amountCents: 96000,
      runningBalanceCents: 0,
      effectiveDate: today,
      memo: "Invoice 1042 marked paid",
      refTable: "mcubed_ar_invoices",
      refId: paidInv,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    },
  ]);

  const invoices: ArInvoice[] = [
    {
      id: invoiceTpl,
      source: "template",
      displayNumber: "MCBI-000001",
      mcbiNumber: "MCBI-000001",
      externalInvNo: null,
      tenantId: "tenant-mg",
      customerName: "MG",
      customerKey: "t:tenant-mg",
      amountCents: 240000,
      invoiceDate: "2026-10-18",
      periodStart: "2026-10-18",
      periodEnd: "2027-01-17",
      templateId: tplMg,
      status: "open",
      paidDate: null,
      paidLedgerId: null,
      email: {
        status: "sent",
        deliveryStatus: "delivered",
        resendId: "re_sample_mg",
        sentAt: "2026-10-18T14:05:00.000Z",
        toEmail: ALLOWLIST_EMAIL,
      },
    },
    {
      id: invoiceMan,
      source: "manual",
      displayNumber: "1041",
      mcbiNumber: null,
      externalInvNo: "1041",
      tenantId: null,
      customerName: "Acme Distributing",
      customerKey: "n:acme distributing",
      amountCents: 125000,
      invoiceDate: "2026-10-08",
      periodStart: null,
      periodEnd: null,
      templateId: null,
      status: "open",
      paidDate: null,
      paidLedgerId: null,
      email: {
        status: "held",
        deliveryStatus: null,
        resendId: null,
        sentAt: null,
        toEmail: "ap@acme.example",
      },
    },
    {
      id: paidInv,
      source: "manual",
      displayNumber: "1042",
      mcbiNumber: null,
      externalInvNo: "1042",
      tenantId: "tenant-yb",
      customerName: "Y&B",
      customerKey: "t:tenant-yb",
      amountCents: 96000,
      invoiceDate: "2026-10-03",
      periodStart: null,
      periodEnd: null,
      templateId: null,
      status: "paid",
      paidDate: today,
      paidLedgerId: paidLed,
      email: null,
    },
  ];

  const templates: ArTemplate[] = [
    {
      id: tplMg,
      tenantId: "tenant-mg",
      customerName: "MG",
      cycle: "quarterly",
      amountCents: 240000,
      recipientEmail: ALLOWLIST_EMAIL,
      startDate: "2026-10-18",
      anchorDay: 18,
      autoSend: true,
      active: true,
      pausedAt: null,
      nextRunDate: "2027-01-18",
      lastInvoice: { displayNumber: "MCBI-000001", invoiceDate: "2026-10-18" },
      sendGate: "allowed",
    },
    {
      id: tplHeld,
      tenantId: null,
      customerName: "Acme Distributing",
      cycle: "monthly",
      amountCents: 75000,
      recipientEmail: "ap@acme.example",
      startDate: "2026-11-01",
      anchorDay: 1,
      autoSend: false,
      active: true,
      pausedAt: null,
      nextRunDate: "2026-11-01",
      lastInvoice: null,
      sendGate: "held",
    },
  ];

  return {
    ledger: ledger,
    audit: [
      {
        id: auditId,
        oldCents: 0,
        newCents: 5000000,
        deltaCents: 5000000,
        note: "Seed opening balance (UI stub)",
        username: STUB_USERNAME,
        createdAt: "2026-10-01T14:00:00.000Z",
      },
    ],
    payables: [
      {
        id: payableId,
        paidDate: "2026-10-12",
        payee: "Staples",
        amountCents: 18500,
        memo: "Office supplies",
        voidedAt: null,
        voidReason: null,
      },
    ],
    invoices: invoices,
    templates: templates,
    tenants: tenants,
    nextMcbi: 2,
  };
}

let state: StubState = seedState();

function persist(): void {
  state.ledger = recomputeRunning(state.ledger);
}

function appendLedger(row: Omit<ArLedgerRow, "runningBalanceCents">): ArLedgerRow {
  const next: ArLedgerRow = { ...row, runningBalanceCents: 0 };
  state.ledger = recomputeRunning(state.ledger.concat([next]));
  return state.ledger[state.ledger.length - 1];
}

function requireId(id: string, label: string): string {
  const trimmed = String(id || "").trim();
  if (!trimmed) throw Object.assign(new Error(label + " not found"), { status: 404 });
  return trimmed;
}

function invoiceById(id: string): ArInvoice {
  const needle = requireId(id, "Invoice");
  for (let i = 0; i < state.invoices.length; i++) {
    if (state.invoices[i].id === needle) return state.invoices[i];
  }
  throw Object.assign(new Error("Invoice not found"), { status: 404 });
}

function payableById(id: string): ArPayable {
  const needle = requireId(id, "Payable");
  for (let i = 0; i < state.payables.length; i++) {
    if (state.payables[i].id === needle) return state.payables[i];
  }
  throw Object.assign(new Error("Payable not found"), { status: 404 });
}

function templateById(id: string): ArTemplate {
  const needle = requireId(id, "Template");
  for (let i = 0; i < state.templates.length; i++) {
    if (state.templates[i].id === needle) return state.templates[i];
  }
  throw Object.assign(new Error("Template not found"), { status: 404 });
}

function templateHasInvoices(id: string): boolean {
  const tpl = templateById(id);
  if (tpl.lastInvoice) return true;
  for (let i = 0; i < state.invoices.length; i++) {
    if (state.invoices[i].templateId === id) return true;
  }
  return false;
}

function replaceInvoice(next: ArInvoice): ArInvoice {
  const copy = { ...next, displayNumber: displayNumberFor(next) };
  state.invoices = state.invoices.map(function (row) {
    return row.id === copy.id ? copy : row;
  });
  return copy;
}

function replaceTemplate(next: ArTemplate): ArTemplate {
  state.templates = state.templates.map(function (row) {
    return row.id === next.id ? next : row;
  });
  return next;
}

function nextMcbiNumber(): string {
  const n = state.nextMcbi;
  state.nextMcbi += 1;
  return "MCBI-" + String(n).padStart(6, "0");
}

function addMonthsIso(iso: string, months: number): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const day = d > last ? last : d;
  return (
    String(ny) +
    "-" +
    String(nm).padStart(2, "0") +
    "-" +
    String(day).padStart(2, "0")
  );
}

function computeNextRun(tpl: Pick<ArTemplate, "startDate" | "cycle" | "lastInvoice" | "active">): string | null {
  if (!tpl.active) return null;
  const step = tpl.cycle === "quarterly" ? 3 : 1;
  if (tpl.lastInvoice && tpl.lastInvoice.invoiceDate) {
    return addMonthsIso(tpl.lastInvoice.invoiceDate, step);
  }
  return tpl.startDate;
}

export const mcubedArUiStub = {
  summary(): ArSummary {
    persist();
    const today = todayEtIso();
    const month = ymPrefix(today);
    let openCount = 0;
    let openTotal = 0;
    let paidMtd = 0;
    for (let i = 0; i < state.invoices.length; i++) {
      const inv = state.invoices[i];
      if (inv.status === "open") {
        openCount += 1;
        openTotal += inv.amountCents;
      }
      if (inv.status === "paid" && inv.paidDate && ymPrefix(inv.paidDate) === month) {
        paidMtd += inv.amountCents;
      }
    }
    let payablesMtd = 0;
    for (let i = 0; i < state.payables.length; i++) {
      const p = state.payables[i];
      if (!p.voidedAt && ymPrefix(p.paidDate) === month) payablesMtd += p.amountCents;
    }
    return {
      balanceCents: balanceOf(state),
      asOf: today,
      openInvoices: { count: openCount, totalCents: openTotal },
      paidMtdCents: paidMtd,
      payablesMtdCents: payablesMtd,
    };
  },

  ledger(limitRaw?: number, cursor?: string | null): ArLedgerPage {
    persist();
    const limit = Math.max(1, Math.min(100, Number(limitRaw) || 25));
    let start = 0;
    if (cursor) {
      for (let i = 0; i < state.ledger.length; i++) {
        if (state.ledger[i].id === cursor) {
          start = i + 1;
          break;
        }
      }
    }
    const rows = state.ledger.slice(start, start + limit);
    const last = rows.length ? rows[rows.length - 1] : null;
    const more = start + rows.length < state.ledger.length;
    return { rows: rows, nextCursor: more && last ? last.id : null };
  },

  postBalance(newBalanceCents: number, note: string): ArBalancePostResult {
    const trimmed = String(note || "").trim();
    if (!trimmed) throw Object.assign(new Error("Note is required"), { status: 400 });
    const oldCents = balanceOf(state);
    const delta = newBalanceCents - oldCents;
    const led = appendLedger({
      id: nid("led"),
      entryType: "adjustment",
      amountCents: delta,
      effectiveDate: todayEtIso(),
      memo: trimmed,
      refTable: "mcubed_ar_balance_audit",
      refId: null,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    });
    const audit: ArBalanceAuditRow = {
      id: nid("aud"),
      oldCents: oldCents,
      newCents: newBalanceCents,
      deltaCents: delta,
      note: trimmed,
      username: STUB_USERNAME,
      createdAt: nowIso(),
    };
    led.refId = audit.id;
    state.audit = [audit].concat(state.audit);
    persist();
    return { balanceCents: balanceOf(state), auditId: audit.id };
  },

  balanceAudit(): { rows: ArBalanceAuditRow[] } {
    return { rows: state.audit.slice() };
  },

  payables(): { rows: ArPayable[] } {
    return { rows: state.payables.slice() };
  },

  createPayable(input: { paidDate: string; payee: string; amountCents: number; memo: string }): { payable: ArPayable } {
    const payee = String(input.payee || "").trim();
    if (!payee) throw Object.assign(new Error("Payee is required"), { status: 400 });
    if (!(input.amountCents > 0)) throw Object.assign(new Error("Amount must be greater than zero"), { status: 400 });
    const payable: ArPayable = {
      id: nid("pay"),
      paidDate: input.paidDate,
      payee: payee,
      amountCents: input.amountCents,
      memo: String(input.memo || "").trim() || null,
      voidedAt: null,
      voidReason: null,
    };
    state.payables = [payable].concat(state.payables);
    appendLedger({
      id: nid("led"),
      entryType: "payable",
      amountCents: -input.amountCents,
      effectiveDate: input.paidDate,
      memo: payable.memo || payee,
      refTable: "mcubed_ar_payables",
      refId: payable.id,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    });
    return { payable: payable };
  },

  voidPayable(id: string, reason: string): { payable: ArPayable } {
    const why = String(reason || "").trim();
    if (!why) throw Object.assign(new Error("Reason is required"), { status: 400 });
    const row = payableById(id);
    if (row.voidedAt) throw Object.assign(new Error("Payable is already void"), { status: 409 });
    const next: ArPayable = { ...row, voidedAt: nowIso(), voidReason: why };
    state.payables = state.payables.map(function (p) {
      return p.id === id ? next : p;
    });
    appendLedger({
      id: nid("led"),
      entryType: "payable_void",
      amountCents: row.amountCents,
      effectiveDate: todayEtIso(),
      memo: why,
      refTable: "mcubed_ar_payables",
      refId: row.id,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    });
    return { payable: next };
  },

  invoices(query?: {
    status?: ArInvoiceStatus | "";
    source?: ArInvoiceSource | "";
    customer?: string;
  }): { rows: ArInvoice[] } {
    const status = query && query.status ? query.status : "";
    const source = query && query.source ? query.source : "";
    const customer = String((query && query.customer) || "")
      .trim()
      .toLowerCase();
    const rows: ArInvoice[] = [];
    for (let i = 0; i < state.invoices.length; i++) {
      const inv = state.invoices[i];
      if (status && inv.status !== status) continue;
      if (source && inv.source !== source) continue;
      if (customer && String(inv.customerName || "").toLowerCase().indexOf(customer) < 0) continue;
      rows.push({ ...inv, displayNumber: displayNumberFor(inv) });
    }
    return { rows: rows };
  },

  createInvoice(input: {
    tenantId?: string;
    customerName: string;
    externalInvNo: string;
    amountCents: number;
    invoiceDate: string;
  }): { invoice: ArInvoice } {
    const customerName = String(input.customerName || "").trim();
    const externalInvNo = String(input.externalInvNo || "").trim();
    const tenantId = String(input.tenantId || "").trim() || null;
    if (!customerName) throw Object.assign(new Error("Customer is required"), { status: 400 });
    if (!externalInvNo) throw Object.assign(new Error("External invoice number is required"), { status: 400 });
    if (!(input.amountCents > 0)) throw Object.assign(new Error("Amount must be greater than zero"), { status: 400 });
    const key = customerKey(tenantId, customerName);
    const needle = externalInvNo.toLowerCase();
    for (let i = 0; i < state.invoices.length; i++) {
      const inv = state.invoices[i];
      if (inv.source !== "manual") continue;
      if (customerKey(inv.tenantId, inv.customerName) !== key) continue;
      if (String(inv.externalInvNo || "").toLowerCase() === needle) {
        throw Object.assign(new Error("Duplicate external invoice number for this customer"), {
          status: 409,
        });
      }
    }
    const invoice: ArInvoice = {
      id: nid("inv"),
      source: "manual",
      displayNumber: externalInvNo,
      mcbiNumber: null,
      externalInvNo: externalInvNo,
      tenantId: tenantId,
      customerName: customerName,
      customerKey: key,
      amountCents: input.amountCents,
      invoiceDate: input.invoiceDate,
      periodStart: null,
      periodEnd: null,
      templateId: null,
      status: "open",
      paidDate: null,
      paidLedgerId: null,
      email: null,
    };
    state.invoices = [invoice].concat(state.invoices);
    return { invoice: invoice };
  },

  markPaid(id: string, paidDate?: string): ArMarkPaidResult {
    const inv = invoiceById(id);
    if (inv.status !== "open") throw Object.assign(new Error("Invoice is not open"), { status: 409 });
    const when = String(paidDate || todayEtIso());
    const ledId = nid("led");
    const next = replaceInvoice({ ...inv, status: "paid", paidDate: when, paidLedgerId: ledId });
    appendLedger({
      id: ledId,
      entryType: "invoice_paid",
      amountCents: inv.amountCents,
      effectiveDate: when,
      memo: "Invoice " + displayNumberFor(inv) + " marked paid",
      refTable: "mcubed_ar_invoices",
      refId: inv.id,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    });
    return { invoice: next, balanceCents: balanceOf(state) };
  },

  undoPaid(id: string): ArMarkPaidResult {
    const inv = invoiceById(id);
    if (inv.status !== "paid") throw Object.assign(new Error("Invoice is not paid"), { status: 409 });
    const next = replaceInvoice({ ...inv, status: "open", paidDate: null, paidLedgerId: null });
    appendLedger({
      id: nid("led"),
      entryType: "invoice_unpaid",
      amountCents: -inv.amountCents,
      effectiveDate: todayEtIso(),
      memo: "Undo paid " + displayNumberFor(inv),
      refTable: "mcubed_ar_invoices",
      refId: inv.id,
      createdBy: STUB_USERNAME,
      createdAt: nowIso(),
    });
    return { invoice: next, balanceCents: balanceOf(state) };
  },

  voidInvoice(id: string, reason: string): { invoice: ArInvoice } {
    const why = String(reason || "").trim();
    if (!why) throw Object.assign(new Error("Reason is required"), { status: 400 });
    const inv = invoiceById(id);
    if (inv.status === "paid") {
      throw Object.assign(new Error("Unpay the invoice before voiding"), { status: 409 });
    }
    if (inv.status === "void") throw Object.assign(new Error("Invoice is already void"), { status: 409 });
    const next = replaceInvoice({ ...inv, status: "void" });
    return { invoice: next };
  },

  sendInvoice(id: string): { email: ArEmailSendResult } {
    const inv = invoiceById(id);
    const to = (inv.email && inv.email.toEmail) || "";
    const gate = to ? sendGateFor(to) : "held";
    const email: ArInvoiceEmail =
      gate === "held"
        ? { status: "held", deliveryStatus: null, resendId: null, sentAt: null, toEmail: to || "" }
        : {
            status: "sent",
            deliveryStatus: "delivered",
            resendId: nid("re"),
            sentAt: nowIso(),
            toEmail: to || ALLOWLIST_EMAIL,
          };
    replaceInvoice({ ...inv, email: email });
    return { email: email };
  },

  templates(): { rows: ArTemplate[] } {
    const rows: ArTemplate[] = [];
    for (let i = 0; i < state.templates.length; i++) {
      const tpl = state.templates[i];
      rows.push({
        ...tpl,
        nextRunDate: computeNextRun(tpl),
        sendGate: sendGateFor(tpl.recipientEmail),
      });
    }
    return { rows: rows };
  },

  createTemplate(input: {
    tenantId?: string;
    customerName: string;
    cycle: ArTemplateCycle;
    amountCents: number;
    recipientEmail: string;
    startDate: string;
    autoSend: boolean;
  }): { template: ArTemplate } {
    const customerName = String(input.customerName || "").trim();
    const recipientEmail = String(input.recipientEmail || "").trim();
    if (!customerName) throw Object.assign(new Error("Customer is required"), { status: 400 });
    if (!recipientEmail) throw Object.assign(new Error("Recipient email is required"), { status: 400 });
    if (!(input.amountCents > 0)) throw Object.assign(new Error("Amount must be greater than zero"), { status: 400 });
    if (input.cycle !== "monthly" && input.cycle !== "quarterly") {
      throw Object.assign(new Error("Cycle must be monthly or quarterly"), { status: 400 });
    }
    const startDate = input.startDate;
    const anchorDay = Number(startDate.slice(8, 10)) || 1;
    const template: ArTemplate = {
      id: nid("tpl"),
      tenantId: String(input.tenantId || "").trim() || null,
      customerName: customerName,
      cycle: input.cycle,
      amountCents: input.amountCents,
      recipientEmail: recipientEmail,
      startDate: startDate,
      anchorDay: anchorDay,
      autoSend: !!input.autoSend,
      active: true,
      pausedAt: null,
      nextRunDate: startDate,
      lastInvoice: null,
      sendGate: sendGateFor(recipientEmail),
    };
    template.nextRunDate = computeNextRun(template);
    state.templates = [template].concat(state.templates);
    return { template: template };
  },

  patchTemplate(
    id: string,
    patch: Partial<{
      tenantId: string | null;
      customerName: string;
      cycle: ArTemplateCycle;
      amountCents: number;
      recipientEmail: string;
      startDate: string;
      autoSend: boolean;
      active: boolean;
    }>
  ): { template: ArTemplate } {
    const row = templateById(id);
    const next: ArTemplate = { ...row };
    const nextCycle = patch.cycle === "monthly" || patch.cycle === "quarterly" ? patch.cycle : row.cycle;
    const nextStart = patch.startDate ? String(patch.startDate) : row.startDate;
    const nextAnchor = patch.startDate ? Number(String(patch.startDate).slice(8, 10)) || row.anchorDay : row.anchorDay;
    const scheduleChanged = nextCycle !== row.cycle || nextStart !== row.startDate || nextAnchor !== row.anchorDay;
    if (scheduleChanged && templateHasInvoices(id)) {
      throw Object.assign(
        new Error("Cannot change start date, cycle, or anchor on a template that already has invoices"),
        { status: 409 }
      );
    }
    if (patch.tenantId !== undefined) next.tenantId = patch.tenantId ? String(patch.tenantId) : null;
    if (patch.customerName != null) next.customerName = String(patch.customerName).trim() || next.customerName;
    next.cycle = nextCycle;
    if (typeof patch.amountCents === "number") next.amountCents = patch.amountCents;
    if (patch.recipientEmail != null) next.recipientEmail = String(patch.recipientEmail).trim() || next.recipientEmail;
    if (patch.startDate) {
      next.startDate = nextStart;
      next.anchorDay = nextAnchor;
    }
    if (typeof patch.autoSend === "boolean") next.autoSend = patch.autoSend;
    if (typeof patch.active === "boolean") {
      next.active = patch.active;
      next.pausedAt = patch.active ? null : nowIso();
    }
    next.sendGate = sendGateFor(next.recipientEmail);
    next.nextRunDate = computeNextRun(next);
    return { template: replaceTemplate(next) };
  },

  tenants(): { rows: ArTenantOption[] } {
    return { rows: state.tenants.slice() };
  },

  /** Reserved so a future template run in the stub can claim MCBI numbers. */
  claimMcbi(): string {
    return nextMcbiNumber();
  },
};

export function resetMcubedArUiStub(): void {
  seq = 0;
  state = seedState();
}

export function mtdWindowForTests() {
  return mtdIso();
}
