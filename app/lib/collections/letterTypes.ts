/**
 * Coder 2 Letters UI contract (checkboxes → these APIs). Email is out of scope.
 *
 * GET  /api/collections/letter-types
 *      → [{ id, name, key }]
 *
 * POST /api/collections/letters/assign
 *      body { letterTypeId | key, invoiceIds: string[], customerId?: string }
 *      → { ok, assignmentId? }
 *
 * POST /api/collections/letters/pdf
 *      body { letterTypeId | key, invoiceIds: string[] }
 *      → application/pdf (one print pack, one page per invoice)
 *
 * GET  /api/collections/letters/history
 *      ?customerId=&invoiceId=&letterTypeId=&action=assign|pdf&from=&to=&limit=
 *      → { events: [{ id, action, when, user, template, invoiceIds, customerId }] }
 *
 * Customer 360 from a letter row (do not invent a second 360 route):
 *   import { customer360Href } from "../mikes360/customerHref"
 *   customer360Href({ customerId }) → /mikes-360/customer?customer=<cust_num>
 */

export type CollectionLetterType = {
  id: string;
  name: string;
  key: string;
};

export type CollectionLetterTemplate = CollectionLetterType & {
  subject: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
};

export const LETTER_INVOICE_MAX = 250;

export const LETTER_TYPES: CollectionLetterType[] = [
  { id: "reminder", name: "Reminder", key: "reminder" },
  { id: "past-due", name: "Past due", key: "past-due" },
  { id: "final-notice", name: "Final notice", key: "final-notice" },
];

const TEMPLATES: Record<string, Omit<CollectionLetterTemplate, keyof CollectionLetterType>> = {
  reminder: {
    subject: "Friendly reminder — Invoice {invoiceId}",
    greeting: "Dear Accounts Payable,",
    paragraphs: [
      "This is a friendly reminder that invoice {invoiceId} remains outstanding.",
      "Invoice date: {invoiceDate}. Original due date: {dueDate}. Current balance: {balance}.",
      "Please remit payment at your earliest convenience. If payment has already been sent, thank you — no further action is needed.",
    ],
    closing: "Sincerely,\nCollections\nMCubed Collections",
  },
  "past-due": {
    subject: "Past due notice — Invoice {invoiceId}",
    greeting: "Dear Accounts Payable,",
    paragraphs: [
      "Our records show that invoice {invoiceId} for {customerName} is past due.",
      "Invoice date: {invoiceDate}. Due date: {dueDate}. Amount now due: {balance}. Days past due: {daysPastDue}.",
      "Please remit the past-due balance immediately to bring this account current. Contact us if you need a copy of the invoice or want to arrange payment.",
    ],
    closing: "Sincerely,\nCollections\nMCubed Collections",
  },
  "final-notice": {
    subject: "Final notice — Invoice {invoiceId}",
    greeting: "Dear Accounts Payable,",
    paragraphs: [
      "This is a final notice regarding invoice {invoiceId}. The balance of {balance} is seriously past due.",
      "Invoice date: {invoiceDate}. Original due date: {dueDate}. Days past due: {daysPastDue}.",
      "Please remit payment in full upon receipt of this letter. If we do not receive payment, we may refer this account for further collection action.",
    ],
    closing: "Sincerely,\nCollections\nMCubed Collections",
  },
};

function normalizeKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function listLetterTypes(): CollectionLetterType[] {
  const out: CollectionLetterType[] = [];
  for (let i = 0; i < LETTER_TYPES.length; i++) {
    const row = LETTER_TYPES[i];
    out.push({ id: row.id, name: row.name, key: row.key });
  }
  return out;
}

export function resolveLetterType(value: unknown): CollectionLetterType | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const key = normalizeKey(raw);
  const aliases: Record<string, string> = {
    reminder: "reminder",
    "past-due": "past-due",
    pastdue: "past-due",
    overdue: "past-due",
    "final-notice": "final-notice",
    finalnotice: "final-notice",
    final: "final-notice",
  };
  const mapped = aliases[key] || aliases[key.replace(/-/g, "")] || key;
  for (let i = 0; i < LETTER_TYPES.length; i++) {
    const row = LETTER_TYPES[i];
    if (row.id === mapped || row.key === mapped || normalizeKey(row.name) === mapped) return row;
  }
  return null;
}

export function letterTemplate(type: CollectionLetterType): CollectionLetterTemplate {
  const extra = TEMPLATES[type.id] || TEMPLATES.reminder;
  return {
    id: type.id,
    name: type.name,
    key: type.key,
    subject: extra.subject,
    greeting: extra.greeting,
    paragraphs: extra.paragraphs.slice(),
    closing: extra.closing,
  };
}

export type LetterSelection = {
  letterType: CollectionLetterType;
  invoiceIds: string[];
  customerId: string | null;
};

export type LetterSelectionError = {
  error: string;
};

function asRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

export function uniqueInvoiceIds(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : raw == null || raw === "" ? [] : [raw];
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const id = String(list[i] == null ? "" : list[i]).trim();
    if (!id) continue;
    const key = id.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(id);
    if (out.length >= LETTER_INVOICE_MAX) break;
  }
  return out;
}

/** Parse Coder 2 assign/pdf JSON. Accepts letterTypeId or key (or letterType / letterTypeKey). */
export function parseLetterSelection(body: unknown): LetterSelection | LetterSelectionError {
  const rec = asRecord(body);
  const type = resolveLetterType(
    rec.letterTypeId ?? rec.key ?? rec.letterTypeKey ?? rec.letterType ?? rec.id
  );
  if (!type) {
    return { error: "Choose a letter type: reminder, past-due, or final-notice." };
  }
  const invoiceIds = uniqueInvoiceIds(rec.invoiceIds != null ? rec.invoiceIds : rec.invoice_ids);
  if (!invoiceIds.length) {
    return { error: "Select at least one invoice." };
  }
  const customerRaw = rec.customerId != null ? rec.customerId : rec.customer_id;
  const customerId = String(customerRaw == null ? "" : customerRaw).trim() || null;
  return { letterType: type, invoiceIds: invoiceIds, customerId: customerId };
}

export function isLetterSelectionError(
  value: LetterSelection | LetterSelectionError
): value is LetterSelectionError {
  return !!(value as LetterSelectionError).error;
}

export type LetterFillValues = {
  invoiceId: string;
  customerName: string;
  invoiceDate: string;
  dueDate: string;
  balance: string;
  daysPastDue: string;
};

export function fillLetterText(text: string, values: LetterFillValues): string {
  return String(text || "")
    .replace(/\{invoiceId\}/g, values.invoiceId)
    .replace(/\{customerName\}/g, values.customerName)
    .replace(/\{invoiceDate\}/g, values.invoiceDate)
    .replace(/\{dueDate\}/g, values.dueDate)
    .replace(/\{balance\}/g, values.balance)
    .replace(/\{daysPastDue\}/g, values.daysPastDue);
}
