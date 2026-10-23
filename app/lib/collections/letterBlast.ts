/**
 * Collection letter blast — one send path per customer.
 *
 * Server regroups selected invoices by customer (AR row is source of truth).
 * A pack for customer A never includes customer B's invoices, letter, or email.
 * Top-level `to` / `recipients` on the request are ignored so one blast cannot
 * become one email with every customer.
 */

import type { LetterCustomer } from "./invoiceShape";
import type { LetterInvoice as LoadedLetterInvoice } from "./loadLetterInvoices";
import {
  fillLetterText,
  isLetterSelectionError,
  parseLetterSelection,
  uniqueInvoiceIds,
  type CollectionLetterType,
} from "./letterTypes";
import { type CustomerEmailResolution } from "./customerEmailXref";
import { formatMoneyExact } from "../format/display";
import { nyCalendarIso } from "../years";
import {
  classifyTypedEmail,
  type LetterSendDisposition,
  type LetterSendMode,
  type LetterSendSkipReason,
} from "./letterSendSafeguards";
export { invoiceFingerprint } from "./letterSendSafeguards";

export const LETTERS_BLAST_EMAIL_PATH = "/api/collections/letters/blast-email";
export const BLAST_CUSTOMER_MAX = 40;

export type BlastInvoice = {
  invoiceId: string;
  customerId: string;
  customerName: string;
  balance: number;
  invoiceDate: string | null;
  dueDate: string | null;
};

export type BlastCustomerPack = {
  customerId: string;
  customerName: string;
  invoiceIds: string[];
  invoices: BlastInvoice[];
};

export type LetterBlastParse = {
  letterType: CollectionLetterType;
  invoiceIds: string[];
  overrides: Record<string, string>;
  invalidOverrides: Record<string, string>;
  hints: Record<string, string>;
  preview: boolean;
};

export type LetterBlastParseError = { error: string };

export type LetterBlastRowStatus =
  | "preview"
  | "sent"
  | "skipped"
  | "error"
  | "dry_run"
  | "mocked"
  | "blocked"
  | "bounced";

export type LetterBlastRow = {
  customerId: string;
  customerName: string;
  invoiceIds: string[];
  invoiceCount: number;
  email: string | null;
  emailStatus: CustomerEmailResolution["status"];
  emailSource: CustomerEmailResolution["source"];
  emailLabel: string;
  emailPath: string;
  status: LetterBlastRowStatus;
  skipReason: BlastSkipReason | null;
  error: string | null;
  assignmentId: string | null;
  sendId: string | null;
  subject: string | null;
  filename: string | null;
  messageText: string | null;
  messageHtml: string | null;
  wouldSendTo: string | null;
  disposition: LetterSendDisposition | null;
  duplicateOf: string | null;
  sendMode: LetterSendMode | null;
  provider: string | null;
  providerMessageId: string | null;
};

export type LetterBlastResult = {
  ok: boolean;
  preview: boolean;
  xrefLoaded: boolean;
  emailPath: string;
  letterType: { id: string; key: string; name: string };
  customerCount: number;
  invoiceCount: number;
  sent: number;
  skipped: number;
  errors: number;
  blocked: number;
  mocked: number;
  dryRun: number;
  bounced: number;
  alreadySent: number;
  wouldSend: number;
  sendMode: LetterSendMode;
  liveSendEnabled: boolean;
  rows: LetterBlastRow[];
};

export type BlastSkipReason = LetterSendSkipReason;

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function sameCustomerId(left: unknown, right: unknown): boolean {
  const a = text(left).toLowerCase();
  const b = text(right).toLowerCase();
  return !!a && !!b && a === b;
}

export function blastInvoiceFromLoaded(invoice: LoadedLetterInvoice): BlastInvoice {
  return {
    invoiceId: text(invoice.invoiceId),
    customerId: text(invoice.customerId),
    customerName: text(invoice.customerName) || text(invoice.customerId) || "Customer",
    balance: Number.isFinite(invoice.balance) ? invoice.balance : 0,
    invoiceDate: invoice.invoiceDate || null,
    dueDate: invoice.dueDate || null,
  };
}

/** Drop any invoice that does not belong to this customer. Empty id → none. */
export function isolateInvoicesForCustomer<T extends { customerId?: string | null }>(
  invoices: T[],
  customerId: string
): T[] {
  const want = text(customerId);
  if (!want) return [];
  const out: T[] = [];
  const list = Array.isArray(invoices) ? invoices : [];
  for (let i = 0; i < list.length; i++) {
    if (sameCustomerId(list[i].customerId, want)) out.push(list[i]);
  }
  return out;
}

export function isolateLoadedInvoices(
  invoices: LoadedLetterInvoice[],
  customerId: string
): LoadedLetterInvoice[] {
  return isolateInvoicesForCustomer(invoices, customerId);
}

export function groupBlastInvoicesByCustomer(invoices: BlastInvoice[]): BlastCustomerPack[] {
  const byId: Record<string, BlastCustomerPack> = {};
  const order: string[] = [];
  const list = Array.isArray(invoices) ? invoices : [];
  for (let i = 0; i < list.length; i++) {
    const invoice = list[i];
    const customerId = text(invoice.customerId);
    if (!customerId || !text(invoice.invoiceId)) continue;
    const key = customerId.toLowerCase();
    let pack = byId[key];
    if (!pack) {
      pack = {
        customerId: customerId,
        customerName: text(invoice.customerName) || customerId,
        invoiceIds: [],
        invoices: [],
      };
      byId[key] = pack;
      order.push(key);
    }
    if (pack.invoiceIds.indexOf(invoice.invoiceId) >= 0) continue;
    pack.invoices.push({
      invoiceId: invoice.invoiceId,
      customerId: pack.customerId,
      customerName: pack.customerName,
      balance: invoice.balance,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
    });
    pack.invoiceIds.push(invoice.invoiceId);
  }
  const out: BlastCustomerPack[] = [];
  for (let j = 0; j < order.length; j++) out.push(byId[order[j]]);
  return out;
}

export function groupLoadedInvoicesForBlast(invoices: LoadedLetterInvoice[]): BlastCustomerPack[] {
  const mapped: BlastInvoice[] = [];
  const list = Array.isArray(invoices) ? invoices : [];
  for (let i = 0; i < list.length; i++) mapped.push(blastInvoiceFromLoaded(list[i]));
  return groupBlastInvoicesByCustomer(mapped);
}

/** Worklist selection → one pack per customer, only that customer's checked invoices. */
export function selectedBlastPacksFromWorklist(
  customers: LetterCustomer[],
  selected: Record<string, boolean>
): BlastCustomerPack[] {
  const packs: BlastCustomerPack[] = [];
  const list = Array.isArray(customers) ? customers : [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const customer = list[i];
    const customerId = text(customer.id);
    if (!customerId || seen[customerId.toLowerCase()]) continue;
    const invoices: BlastInvoice[] = [];
    const invoiceIds: string[] = [];
    for (let j = 0; j < customer.invoices.length; j++) {
      const invoice = customer.invoices[j];
      if (!selected[invoice.id] && !selected[invoice.invoiceNum]) continue;
      if (!sameCustomerId(invoice.customerId || customerId, customerId)) continue;
      const invoiceId = text(invoice.id || invoice.invoiceNum);
      if (!invoiceId || invoiceIds.indexOf(invoiceId) >= 0) continue;
      invoiceIds.push(invoiceId);
      invoices.push({
        invoiceId: invoiceId,
        customerId: customerId,
        customerName: text(customer.name) || customerId,
        balance: Number.isFinite(invoice.balance) ? invoice.balance : 0,
        invoiceDate: invoice.invoiceDate,
        dueDate: invoice.dueDate,
      });
    }
    if (!invoiceIds.length) continue;
    seen[customerId.toLowerCase()] = true;
    packs.push({
      customerId: customerId,
      customerName: text(customer.name) || customerId,
      invoiceIds: invoiceIds,
      invoices: invoices,
    });
  }
  return packs;
}

/** Worklist hint only fills invoices that AR did not identify. Never overrides a loaded customerId. */
export function applyCustomerHints(
  invoices: LoadedLetterInvoice[],
  hints: Record<string, string>
): LoadedLetterInvoice[] {
  const out: LoadedLetterInvoice[] = [];
  const list = Array.isArray(invoices) ? invoices : [];
  for (let i = 0; i < list.length; i++) {
    const invoice = list[i];
    if (text(invoice.customerId)) {
      out.push(invoice);
      continue;
    }
    const hinted =
      hints[invoice.invoiceId] ||
      hints[invoice.invoiceId.toLowerCase()] ||
      "";
    const customerId = text(hinted);
    if (!customerId) {
      out.push(invoice);
      continue;
    }
    out.push({
      ...invoice,
      customerId: customerId,
      customerName: text(invoice.customerName) || customerId,
    });
  }
  return out;
}

export function customerHintsFromPacks(packs: BlastCustomerPack[]): Record<string, string> {
  const hints: Record<string, string> = {};
  for (let i = 0; i < packs.length; i++) {
    const pack = packs[i];
    for (let j = 0; j < pack.invoiceIds.length; j++) {
      hints[pack.invoiceIds[j]] = pack.customerId;
    }
  }
  return hints;
}

export function parseCustomerHints(raw: unknown): Record<string, string> {
  const hints: Record<string, string> = {};
  if (!raw) return hints;
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const rec = asRecord(raw[i]);
      const customerId = text(rec.customerId != null ? rec.customerId : rec.customer_id);
      const ids = uniqueInvoiceIds(rec.invoiceIds != null ? rec.invoiceIds : rec.invoice_ids);
      if (!customerId) continue;
      for (let j = 0; j < ids.length; j++) hints[ids[j]] = customerId;
    }
    return hints;
  }
  const rec = asRecord(raw);
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) {
    const invoiceId = text(keys[i]);
    const customerId = text(rec[keys[i]]);
    if (invoiceId && customerId) hints[invoiceId] = customerId;
  }
  return hints;
}

export type ParsedEmailOverrides = {
  overrides: Record<string, string>;
  invalidOverrides: Record<string, string>;
};

export function parseEmailOverrideInput(raw: unknown): ParsedEmailOverrides {
  const overrides: Record<string, string> = {};
  const invalidOverrides: Record<string, string> = {};
  if (!raw) return { overrides: overrides, invalidOverrides: invalidOverrides };
  const take = function (customerId: string, value: unknown) {
    const id = text(customerId);
    if (!id) return;
    const typed = classifyTypedEmail(value);
    if (!typed.raw) return;
    if (typed.email) overrides[id] = typed.email;
    else invalidOverrides[id] = typed.raw;
  };
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const rec = asRecord(raw[i]);
      take(text(rec.customerId != null ? rec.customerId : rec.customer_id), rec.email != null ? rec.email : rec.overrideEmail);
    }
    return { overrides: overrides, invalidOverrides: invalidOverrides };
  }
  const rec = asRecord(raw);
  const keys = Object.keys(rec);
  for (let i = 0; i < keys.length; i++) take(keys[i], rec[keys[i]]);
  return { overrides: overrides, invalidOverrides: invalidOverrides };
}

export function parseEmailOverrides(raw: unknown): Record<string, string> {
  return parseEmailOverrideInput(raw).overrides;
}

export function overrideForCustomer(overrides: Record<string, string>, customerId: string): string | null {
  const want = text(customerId);
  if (!want) return null;
  if (overrides[want]) return overrides[want];
  const keys = Object.keys(overrides);
  for (let i = 0; i < keys.length; i++) {
    if (sameCustomerId(keys[i], want)) return overrides[keys[i]];
  }
  return null;
}

export function parseLetterBlastBody(
  body: unknown,
  catalog?: CollectionLetterType[] | null
): LetterBlastParse | LetterBlastParseError {
  const selected = parseLetterSelection(body, catalog);
  if (isLetterSelectionError(selected)) return selected;
  const rec = asRecord(body);
  const parsedOverrides = parseEmailOverrideInput(rec.overrides != null ? rec.overrides : rec.overrideEmails);
  return {
    letterType: selected.letterType,
    invoiceIds: selected.invoiceIds,
    overrides: parsedOverrides.overrides,
    invalidOverrides: parsedOverrides.invalidOverrides,
    hints: parseCustomerHints(rec.customers != null ? rec.customers : rec.hints),
    preview: rec.preview === true || rec.preview === "true" || rec.preview === 1,
  };
}

export function isLetterBlastParseError(
  value: LetterBlastParse | LetterBlastParseError
): value is LetterBlastParseError {
  return !!(value as LetterBlastParseError).error;
}

export function blastInvoiceIds(packs: BlastCustomerPack[]): string[] {
  const ids: string[] = [];
  for (let i = 0; i < packs.length; i++) {
    for (let j = 0; j < packs[i].invoiceIds.length; j++) ids.push(packs[i].invoiceIds[j]);
  }
  return uniqueInvoiceIds(ids);
}

export function letterBlastPdfFilename(opts: {
  key: string;
  customerId: string;
  asOf: string;
  now?: Date;
}): string {
  const day = String(opts.asOf || nyCalendarIso(opts.now)).slice(0, 10);
  const customer = text(opts.customerId)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const key = text(opts.key).replace(/[^A-Za-z0-9._-]+/g, "-") || "letter";
  return "collections-" + key + (customer ? "-" + customer : "") + "-" + day + ".pdf";
}

export function packHasForeignInvoice(pack: BlastCustomerPack): boolean {
  for (let i = 0; i < pack.invoices.length; i++) {
    if (!sameCustomerId(pack.invoices[i].customerId, pack.customerId)) return true;
    if (pack.invoiceIds.indexOf(pack.invoices[i].invoiceId) < 0) return true;
  }
  return false;
}

function esc(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(value: number) {
  return formatMoneyExact(Number.isFinite(value) ? value : 0, "signed", "$0.00");
}

export function composeLetterBlastMail(opts: {
  letterType: CollectionLetterType;
  pack: BlastCustomerPack;
  asOf: string;
  senderName?: string | null;
  subjectTemplate?: string | null;
}): { subject: string; html: string; text: string } {
  if (packHasForeignInvoice(opts.pack)) {
    throw new Error("Blast pack mixed customers; send aborted for isolation.");
  }
  const first = opts.pack.invoices[0];
  const customerName = opts.pack.customerName || opts.pack.customerId || "Customer";
  const values = {
    invoiceId: first ? first.invoiceId : "—",
    customerName: customerName,
    invoiceDate: first && first.invoiceDate ? first.invoiceDate : "—",
    dueDate: first && first.dueDate ? first.dueDate : "—",
    balance: first ? money(first.balance) : "$0.00",
    daysPastDue: "0",
  };
  const templated = opts.subjectTemplate ? fillLetterText(opts.subjectTemplate, values) : "";
  const subject =
    templated || opts.letterType.name + " — " + customerName + " · " + opts.pack.customerId;
  const invoiceLines: string[] = [];
  const invoiceText: string[] = [];
  for (let i = 0; i < opts.pack.invoices.length; i++) {
    const invoice = opts.pack.invoices[i];
    invoiceLines.push(
      "<li style=\"margin:0 0 6px 0;\">Invoice " +
        esc(invoice.invoiceId) +
        " · balance " +
        esc(money(invoice.balance)) +
        (invoice.dueDate ? " · due " + esc(invoice.dueDate) : "") +
        "</li>"
    );
    invoiceText.push(
      "- Invoice " + invoice.invoiceId + " · " + money(invoice.balance) + (invoice.dueDate ? " · due " + invoice.dueDate : "")
    );
  }
  const sender = String(opts.senderName || "").trim() || "Collections";
  const html =
    "<!doctype html><html><body style=\"margin:0;background:#140f1c;color:#ffffff;font-family:Arial,sans-serif;\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#140f1c;\">" +
    "<tr><td style=\"padding:24px;\">" +
    "<table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;margin:0 auto;\">" +
    "<tr><td style=\"color:#1E90FF;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;font-weight:700;\">Ask Mike Collections</td></tr>" +
    "<tr><td style=\"padding-top:8px;color:#ffffff;font-size:20px;font-weight:700;\">" +
    esc(opts.letterType.name) +
    "</td></tr>" +
    "<tr><td style=\"padding-top:6px;color:#9e8fb8;font-size:12px;\">" +
    esc(customerName) +
    " · Customer # " +
    esc(opts.pack.customerId) +
    " · " +
    esc(opts.asOf) +
    "</td></tr>" +
    "<tr><td style=\"padding-top:16px;color:#ffffff;font-size:14px;line-height:1.55;\">This email is for <strong>" +
    esc(customerName) +
    "</strong> only. The attached PDF covers the invoices listed below — no other customers.</td></tr>" +
    "<tr><td style=\"padding-top:12px;\"><ul style=\"margin:0 0 0 16px;padding:0;color:#ffffff;font-size:13px;\">" +
    invoiceLines.join("") +
    "</ul></td></tr>" +
    "<tr><td style=\"padding-top:16px;color:#9e8fb8;font-size:12px;\">PDF attached. " +
    esc(sender) +
    "</td></tr>" +
    "</table></td></tr></table></body></html>";
  const text =
    opts.letterType.name +
    "\n" +
    customerName +
    " · Customer # " +
    opts.pack.customerId +
    " · " +
    opts.asOf +
    "\n\nThis email is for " +
    customerName +
    " only.\n\n" +
    invoiceText.join("\n") +
    "\n\nPDF attached.\n" +
    sender;
  return { subject: subject, html: html, text: text };
}
