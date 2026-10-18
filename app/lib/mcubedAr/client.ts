/**
 * Browser client for `/api/admin/ar`.
 * On a 404 from GET /summary (PR A not deployed), latches the UI stub so the
 * four tabs can be reviewed. Remove the stub latch after rebasing onto PR A.
 */

import { arApiPath, arInvoicePdfHref } from "./routes";
import { mcubedArUiStub } from "./uiStub";
import type {
  ArBalanceAuditRow,
  ArBalancePostResult,
  ArEmailSendResult,
  ArInvoice,
  ArInvoiceSource,
  ArInvoiceStatus,
  ArLedgerPage,
  ArMarkPaidResult,
  ArPayable,
  ArSummary,
  ArTemplate,
  ArTemplateCycle,
  ArTenantOption,
} from "./types";

export class McubedArApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "McubedArApiError";
    this.status = status;
  }
}

export function arErrorMessage(data: unknown, fallback = "Request failed"): string {
  if (data && typeof data === "object") {
    const err = (data as { error?: unknown }).error;
    if (typeof err === "string" && err.trim()) return err.trim();
  }
  return fallback;
}

export type McubedArClientMode = "unknown" | "live" | "stub";

let mode: McubedArClientMode = "unknown";

export function getMcubedArClientMode(): McubedArClientMode {
  return mode;
}

export function setMcubedArClientModeForTests(next: McubedArClientMode): void {
  mode = next;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 180) || res.statusText };
  }
}

function asError(err: unknown, fallback: string, status = 400): McubedArApiError {
  if (err instanceof McubedArApiError) return err;
  const rec = err as { message?: string; status?: number };
  const message = rec && rec.message ? String(rec.message) : fallback;
  const code = rec && typeof rec.status === "number" ? rec.status : status;
  return new McubedArApiError(message, code);
}

async function liveJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(arApiPath(path), {
    method: method,
    headers: body == null ? undefined : { "Content-Type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const data = await readBody(res);
  if (!res.ok) {
    throw new McubedArApiError(arErrorMessage(data, res.statusText || "Request failed"), res.status);
  }
  return data as T;
}

export async function probeMcubedArApi(): Promise<McubedArClientMode> {
  if (mode !== "unknown") return mode;
  try {
    const res = await fetch(arApiPath("summary"), { method: "GET" });
    if (res.status === 404) {
      mode = "stub";
      return mode;
    }
    if (res.status === 401 || res.status === 403) {
      const data = await readBody(res);
      throw new McubedArApiError(arErrorMessage(data, "Master only"), res.status);
    }
    if (!res.ok) {
      const data = await readBody(res);
      throw new McubedArApiError(arErrorMessage(data, "Failed to load AR summary"), res.status);
    }
    mode = "live";
    return mode;
  } catch (err) {
    if (err instanceof McubedArApiError) throw err;
    throw new McubedArApiError(err instanceof Error ? err.message : "Failed to reach AR APIs", 0);
  }
}

export async function loadArSummary(): Promise<ArSummary> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.summary();
  return liveJson<ArSummary>("GET", "summary");
}

export async function loadArLedger(opts?: { limit?: number; cursor?: string | null }): Promise<ArLedgerPage> {
  const current = await probeMcubedArApi();
  const limit = opts && opts.limit != null ? opts.limit : 25;
  const cursor = opts && opts.cursor ? opts.cursor : "";
  if (current === "stub") return mcubedArUiStub.ledger(limit, cursor);
  const qs = new URLSearchParams();
  qs.set("limit", String(limit));
  if (cursor) qs.set("cursor", cursor);
  return liveJson<ArLedgerPage>("GET", "ledger?" + qs.toString());
}

export async function postArBalance(input: { newBalanceCents: number; note: string }): Promise<ArBalancePostResult> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.postBalance(input.newBalanceCents, input.note);
    } catch (err) {
      throw asError(err, "Could not update balance");
    }
  }
  return liveJson<ArBalancePostResult>("POST", "balance", input);
}

export async function loadArBalanceAudit(): Promise<{ rows: ArBalanceAuditRow[] }> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.balanceAudit();
  return liveJson<{ rows: ArBalanceAuditRow[] }>("GET", "balance/audit");
}

export async function loadArPayables(): Promise<{ rows: ArPayable[] }> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.payables();
  return liveJson<{ rows: ArPayable[] }>("GET", "payables");
}

export async function createArPayable(input: {
  paidDate: string;
  payee: string;
  amountCents: number;
  memo: string;
}): Promise<{ payable: ArPayable }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.createPayable(input);
    } catch (err) {
      throw asError(err, "Could not add payable");
    }
  }
  return liveJson<{ payable: ArPayable }>("POST", "payables", input);
}

export async function voidArPayable(id: string, reason: string): Promise<{ payable: ArPayable }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.voidPayable(id, reason);
    } catch (err) {
      throw asError(err, "Could not void payable");
    }
  }
  return liveJson<{ payable: ArPayable }>("POST", "payables/" + encodeURIComponent(id) + "/void", { reason: reason });
}

export async function loadArInvoices(query?: {
  status?: ArInvoiceStatus | "";
  source?: ArInvoiceSource | "";
  customer?: string;
}): Promise<{ rows: ArInvoice[] }> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.invoices(query);
  const qs = new URLSearchParams();
  if (query && query.status) qs.set("status", query.status);
  if (query && query.source) qs.set("source", query.source);
  if (query && query.customer) qs.set("customer", query.customer);
  const extra = qs.toString();
  return liveJson<{ rows: ArInvoice[] }>("GET", extra ? "invoices?" + extra : "invoices");
}

export async function createArManualInvoice(input: {
  tenantId?: string;
  customerName: string;
  externalInvNo: string;
  amountCents: number;
  invoiceDate: string;
}): Promise<{ invoice: ArInvoice }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.createInvoice(input);
    } catch (err) {
      throw asError(err, "Could not record invoice");
    }
  }
  return liveJson<{ invoice: ArInvoice }>("POST", "invoices", input);
}

export async function markArInvoicePaid(id: string, paidDate?: string): Promise<ArMarkPaidResult> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.markPaid(id, paidDate);
    } catch (err) {
      throw asError(err, "Could not mark paid");
    }
  }
  return liveJson<ArMarkPaidResult>("POST", "invoices/" + encodeURIComponent(id) + "/mark-paid", {
    paidDate: paidDate,
  });
}

export async function undoArInvoicePaid(id: string): Promise<ArMarkPaidResult> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.undoPaid(id);
    } catch (err) {
      throw asError(err, "Could not undo paid");
    }
  }
  return liveJson<ArMarkPaidResult>("POST", "invoices/" + encodeURIComponent(id) + "/undo-paid");
}

export async function voidArInvoice(id: string, reason: string): Promise<{ invoice: ArInvoice }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.voidInvoice(id, reason);
    } catch (err) {
      throw asError(err, "Could not void invoice");
    }
  }
  return liveJson<{ invoice: ArInvoice }>("POST", "invoices/" + encodeURIComponent(id) + "/void", { reason: reason });
}

export async function sendArInvoice(id: string): Promise<{ email: ArEmailSendResult }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.sendInvoice(id);
    } catch (err) {
      throw asError(err, "Could not send email");
    }
  }
  return liveJson<{ email: ArEmailSendResult }>("POST", "invoices/" + encodeURIComponent(id) + "/send");
}

export function arInvoicePdfUrl(id: string): string {
  return arInvoicePdfHref(id);
}

export async function loadArTemplates(): Promise<{ rows: ArTemplate[] }> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.templates();
  return liveJson<{ rows: ArTemplate[] }>("GET", "templates");
}

export async function createArTemplate(input: {
  tenantId?: string;
  customerName: string;
  cycle: ArTemplateCycle;
  amountCents: number;
  recipientEmail: string;
  startDate: string;
  autoSend: boolean;
}): Promise<{ template: ArTemplate }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.createTemplate(input);
    } catch (err) {
      throw asError(err, "Could not create template");
    }
  }
  return liveJson<{ template: ArTemplate }>("POST", "templates", input);
}

export async function patchArTemplate(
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
): Promise<{ template: ArTemplate }> {
  const current = await probeMcubedArApi();
  if (current === "stub") {
    try {
      return mcubedArUiStub.patchTemplate(id, patch);
    } catch (err) {
      throw asError(err, "Could not update template");
    }
  }
  return liveJson<{ template: ArTemplate }>("PATCH", "templates/" + encodeURIComponent(id), patch);
}

export async function loadArTenants(): Promise<{ rows: ArTenantOption[] }> {
  const current = await probeMcubedArApi();
  if (current === "stub") return mcubedArUiStub.tenants();
  return liveJson<{ rows: ArTenantOption[] }>("GET", "tenants");
}

export function catchArError(err: unknown, fallback: string): string {
  return asError(err, fallback).message;
}
