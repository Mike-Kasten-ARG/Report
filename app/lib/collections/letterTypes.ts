/**
 * Letter Type Master + Coder 2/4 print-pack contract.
 * Blast email is a separate send path (POST /api/collections/letters/blast-email).
 *
 * Store: public.collection_letter_types (global, not tenant-scoped)
 *   id text PK, key text UNIQUE, name text,
 *   subject, greeting, paragraphs jsonb, closing,
 *   active boolean, seeded boolean, sort_order, created_at, updated_at
 * Body/template text = paragraphs joined with blank lines (`body` on the API).
 * Placeholders filled at PDF time: {invoiceId} {customerName} {invoiceDate} {dueDate} {balance} {daysPastDue}
 *
 * GET  /api/collections/letter-types
 *      active types only → [{ id, name, key, subject, greeting, paragraphs, closing, body, active, ... }]
 *      Coder 2 Letters UI may keep reading only { id, name, key } (extra fields are backward compatible).
 *
 * GET  /api/collections/letter-types?all=1
 *      master records including inactive (same object shape)
 *
 * POST /api/collections/letter-types
 * PATCH /api/collections/letter-types/:id
 *
 * POST /api/collections/letters/assign
 *      body { letterTypeId | key, invoiceIds: string[], customerId?: string }
 *      → { ok, assignmentId? }
 *
 * POST /api/collections/letters/pdf
 *      body { letterTypeId | key, invoiceIds: string[] }
 *      → application/pdf (one print pack; one letter per customer with an invoice table)
 *      Every selected invoice prints. The table paginates — no silent 250 cap.
 *      Reads **live** master body text from collection_letter_types, not hardcoded #119 strings.
 *      Optional per-customer logo from public.collection_customer_logos.logo_url
 *      (missing / invalid logo → no image, letter still prints).
 *      Company letterhead + sender from public.collection_letterhead_settings
 *      (GET/POST/DELETE /api/collections/letterhead). Distinct from customer logos.
 *      Layout is a collections letter (letterhead band, invoice table, amount due),
 *      not a stacked text dump. Email / Coder 5 blast UI is out of scope.
 *
 * POST /api/collections/letters/blast-email
 *      body { letterTypeId | key, invoiceIds, overrides?: { [customerId]: email }, preview?: true }
 *      One email per customer. Server regroups invoices (no cross-customer leakage).
 *      Recipients from Customer→Email xref (stub: xref_not_loaded). Overrides are not stored.
 *      Confirm is dry-run / mock only. LIVE_COLLECTIONS_BULK_SEND_ENABLED stays false.
 *
 * GET  /api/collections/letters/history
 *      ?customerId=&invoiceId=&letterTypeId=&action=assign|pdf|email&from=&to=&limit=
 *      → { events: [{ id, action, when, user, template, invoiceIds, customerId }] }
 *
 * GET  /api/collections/letters/sends
 *      complete outbound ledger (recipient, subject, status, bounce)
 * POST /api/collections/letters/sends/bounce
 *      mock-only bounce status — live webhooks rejected.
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

export type LetterTemplateSource = "master" | "missing-master";

export type CollectionLetterTemplate = CollectionLetterType & {
  subject: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
  /** Print-pack provenance. Seed overlay is never a PDF source. */
  source?: LetterTemplateSource;
};

export type CollectionLetterMaster = CollectionLetterTemplate & {
  body: string;
  active: boolean;
  seeded: boolean;
  sortOrder: number;
  updatedAt: string | null;
};

export const LETTER_TYPES: CollectionLetterType[] = [
  { id: "reminder", name: "Reminder", key: "reminder" },
  { id: "past-due", name: "Past due", key: "past-due" },
  { id: "final-notice", name: "Final notice", key: "final-notice" },
];

export const LETTER_TYPE_ALIASES: Record<string, string> = {
  reminder: "reminder",
  "past-due": "past-due",
  pastdue: "past-due",
  overdue: "past-due",
  "final-notice": "final-notice",
  finalnotice: "final-notice",
  final: "final-notice",
};

export const SEED_LETTER_TEMPLATES: Record<string, Omit<CollectionLetterTemplate, keyof CollectionLetterType>> = {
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

export function normalizeLetterKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function slugifyLetterKey(value: unknown): string {
  return normalizeLetterKey(value);
}

export function isSeededLetterKey(value: unknown): boolean {
  const key = normalizeLetterKey(value);
  return key === "reminder" || key === "past-due" || key === "final-notice";
}

export function publicLetterType(row: CollectionLetterType): CollectionLetterType {
  return { id: row.id, name: row.name, key: row.key };
}

export function publicLetterTypes(rows: CollectionLetterType[]): CollectionLetterType[] {
  const out: CollectionLetterType[] = [];
  for (let i = 0; i < rows.length; i++) out.push(publicLetterType(rows[i]));
  return out;
}

export function bodyFromParagraphs(paragraphs: string[] | null | undefined): string {
  const out: string[] = [];
  const list = Array.isArray(paragraphs) ? paragraphs : [];
  for (let i = 0; i < list.length; i++) {
    const line = String(list[i] == null ? "" : list[i]).trim();
    if (line) out.push(line);
  }
  return out.join("\n\n");
}

export function paragraphsFromBody(body: unknown): string[] {
  const raw = String(body == null ? "" : body).replace(/\r\n/g, "\n").trim();
  if (!raw) return [];
  const splitter = /\n\s*\n/.test(raw) ? /\n\s*\n/ : /\n/;
  const chunks = raw.split(splitter);
  const out: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const line = chunks[i].trim();
    if (line) out.push(line);
  }
  return out;
}

export function seedLetterMasters(): CollectionLetterMaster[] {
  const out: CollectionLetterMaster[] = [];
  for (let i = 0; i < LETTER_TYPES.length; i++) {
    const row = LETTER_TYPES[i];
    const extra = SEED_LETTER_TEMPLATES[row.id] || SEED_LETTER_TEMPLATES.reminder;
    const paragraphs = extra.paragraphs.slice();
    out.push({
      id: row.id,
      name: row.name,
      key: row.key,
      subject: extra.subject,
      greeting: extra.greeting,
      paragraphs: paragraphs,
      closing: extra.closing,
      body: bodyFromParagraphs(paragraphs),
      active: true,
      seeded: true,
      sortOrder: (i + 1) * 10,
      updatedAt: null,
    });
  }
  return out;
}

export function listLetterTypes(): CollectionLetterType[] {
  return publicLetterTypes(LETTER_TYPES);
}

function catalogRows(catalog?: CollectionLetterType[] | null): CollectionLetterType[] {
  if (catalog && catalog.length) return catalog;
  return LETTER_TYPES;
}

export function resolveLetterType(
  value: unknown,
  catalog?: CollectionLetterType[] | null
): CollectionLetterType | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const key = normalizeLetterKey(raw);
  const mapped = LETTER_TYPE_ALIASES[key] || LETTER_TYPE_ALIASES[key.replace(/-/g, "")] || key;
  const rows = catalogRows(catalog);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.id === mapped || row.key === mapped) return row;
    if (row.id === key || row.key === key) return row;
    if (row.id === raw || row.key === raw) return row;
    if (normalizeLetterKey(row.name) === mapped || normalizeLetterKey(row.name) === key) return row;
  }
  return null;
}

/**
 * Seed overlay for first-run DB insert / master UI defaults only.
 * Print-pack PDF must call printPackTemplate — never this — so hardcoded
 * reminder/past-due/final-notice copy is not the primary letter body.
 */
export function letterTemplate(
  type: CollectionLetterType,
  extra?: Partial<CollectionLetterTemplate> | CollectionLetterMaster | null
): CollectionLetterTemplate {
  const seed = SEED_LETTER_TEMPLATES[type.id] || SEED_LETTER_TEMPLATES.reminder;
  const paragraphs =
    extra && Array.isArray(extra.paragraphs) && extra.paragraphs.length
      ? extra.paragraphs.slice()
      : extra && "body" in extra && String((extra as CollectionLetterMaster).body || "").trim()
        ? paragraphsFromBody((extra as CollectionLetterMaster).body)
        : seed.paragraphs.slice();
  return {
    id: type.id,
    name: type.name,
    key: type.key,
    subject: String((extra && extra.subject) || seed.subject),
    greeting: String((extra && extra.greeting) || seed.greeting),
    paragraphs: paragraphs,
    closing: String((extra && extra.closing) || seed.closing),
  };
}

export function missingMasterNotice(
  type: CollectionLetterType,
  reason: "missing" | "empty-body" = "missing"
): string {
  if (reason === "empty-body") {
    return (
      'Letter Type Master has no body text for "' +
      type.name +
      '". Open Letter types and add paragraphs, then print again.'
    );
  }
  return (
    'Letter Type Master has no saved text for "' +
    type.name +
    '" (' +
    type.key +
    "). Open Letter types, add the body, then print again."
  );
}

export function findLetterMaster(
  catalog: CollectionLetterMaster[] | null | undefined,
  type: CollectionLetterType
): CollectionLetterMaster | null {
  if (!catalog || !catalog.length) return null;
  for (let i = 0; i < catalog.length; i++) {
    const row = catalog[i];
    if (row.id === type.id || row.key === type.key) return row;
    if (row.id === type.key || row.key === type.id) return row;
  }
  return null;
}

function masterBodyRaw(master: object): string {
  const rec = master as Record<string, unknown>;
  if (rec.body != null && String(rec.body).trim()) return String(rec.body);
  if (rec.bodyText != null && String(rec.bodyText).trim()) return String(rec.bodyText);
  return "";
}

function masterParagraphs(
  master: (Partial<CollectionLetterTemplate> & { body?: string; bodyText?: string }) | CollectionLetterMaster
): string[] {
  if (Array.isArray(master.paragraphs) && master.paragraphs.length) {
    return master.paragraphs.slice();
  }
  return paragraphsFromBody(masterBodyRaw(master));
}

/** Print-pack body from Letter Type Master only. No seed-template overlay. */
export function printPackTemplate(
  type: CollectionLetterType,
  master?: (Partial<CollectionLetterTemplate> & { body?: string; bodyText?: string }) | CollectionLetterMaster | null
): CollectionLetterTemplate {
  if (!master) {
    return {
      id: type.id,
      name: type.name,
      key: type.key,
      subject: type.name,
      greeting: "",
      paragraphs: [missingMasterNotice(type, "missing")],
      closing: "",
      source: "missing-master",
    };
  }
  const paragraphs = masterParagraphs(master);
  const name = String(master.name || type.name);
  if (!paragraphs.length) {
    return {
      id: type.id,
      name: name,
      key: type.key,
      subject: String(master.subject || type.name),
      greeting: String(master.greeting == null ? "" : master.greeting),
      paragraphs: [missingMasterNotice({ id: type.id, name: name, key: type.key }, "empty-body")],
      closing: String(master.closing == null ? "" : master.closing),
      source: "missing-master",
    };
  }
  return {
    id: type.id,
    name: name,
    key: type.key,
    subject: String(master.subject == null || master.subject === "" ? type.name : master.subject),
    greeting: String(master.greeting == null ? "" : master.greeting),
    paragraphs: paragraphs,
    closing: String(master.closing == null ? "" : master.closing),
    source: master.source === "missing-master" ? "missing-master" : "master",
  };
}

export function letterTemplateFromMaster(master: CollectionLetterMaster): CollectionLetterTemplate {
  return printPackTemplate(master, master);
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

/** Dedupe invoice ids in selection order. No silent print-pack cap. */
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
  }
  return out;
}

/** Parse Coder 2 assign/pdf JSON. Accepts letterTypeId or key (or letterType / letterTypeKey). */
export function parseLetterSelection(
  body: unknown,
  catalog?: CollectionLetterType[] | null
): LetterSelection | LetterSelectionError {
  const rec = asRecord(body);
  const type = resolveLetterType(
    rec.letterTypeId ?? rec.key ?? rec.letterTypeKey ?? rec.letterType ?? rec.id,
    catalog
  );
  if (!type) {
    return { error: "Choose a letter type." };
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

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function boolish(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "t" || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "f" || value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, max);
}

export type LetterTypeWrite = {
  name: string;
  key: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
  active: boolean;
  sortOrder: number | null;
};

export function parseLetterTypeWrite(
  body: unknown,
  opts?: { partial?: boolean; existing?: CollectionLetterMaster | null }
): LetterTypeWrite | { error: string } {
  const rec = asRecord(body);
  const existing = opts && opts.existing ? opts.existing : null;
  const partial = !!(opts && opts.partial && existing);
  const name = text(rec.name != null ? rec.name : existing ? existing.name : "");
  if (!name) return { error: "Enter a letter type name." };
  if (name.length > 80) return { error: "Letter type name must be 80 characters or fewer." };

  let key = slugifyLetterKey(rec.key != null ? rec.key : rec.id != null ? rec.id : "");
  if (!key) key = slugifyLetterKey(existing ? existing.key : name);
  if (!key) return { error: "Enter a letter type key (for example reminder or legal-hold)." };
  if (key.length < 2 || key.length > 40) return { error: "Letter type key must be 2–40 characters." };
  if (existing && existing.seeded && key !== existing.key) {
    return { error: "Seeded letter type keys cannot be changed." };
  }
  if (existing && key !== existing.key && existing.seeded === false) {
    return { error: "Letter type key cannot be changed after create." };
  }

  const subjectSource = rec.subject != null ? rec.subject : existing ? existing.subject : "";
  const greetingSource = rec.greeting != null ? rec.greeting : existing ? existing.greeting : "Dear Accounts Payable,";
  const closingSource =
    rec.closing != null ? rec.closing : existing ? existing.closing : "Sincerely,\nCollections\nMCubed Collections";
  let paragraphs: string[] = [];
  if (Array.isArray(rec.paragraphs)) {
    paragraphs = paragraphsFromBody(rec.paragraphs.join("\n\n"));
  } else if (rec.body != null) {
    paragraphs = paragraphsFromBody(rec.body);
  } else if (rec.bodyText != null) {
    paragraphs = paragraphsFromBody(rec.bodyText);
  } else if (rec.template != null) {
    paragraphs = paragraphsFromBody(rec.template);
  } else if (existing) {
    paragraphs = existing.paragraphs.slice();
  }
  if (!paragraphs.length && !partial) {
    return { error: "Enter letter body text. Placeholders: {invoiceId}, {customerName}, {invoiceDate}, {dueDate}, {balance}, {daysPastDue}." };
  }
  if (!paragraphs.length && existing) paragraphs = existing.paragraphs.slice();
  const bodyText = bodyFromParagraphs(paragraphs);
  if (bodyText.length > 20000) return { error: "Letter body must be 20,000 characters or fewer." };

  const active = rec.active != null || rec.inactive != null
    ? rec.inactive != null
      ? !boolish(rec.inactive, false)
      : boolish(rec.active, true)
    : existing
      ? existing.active
      : true;

  let sortOrder: number | null = null;
  if (rec.sortOrder != null || rec.sort_order != null) {
    const n = Number(rec.sortOrder != null ? rec.sortOrder : rec.sort_order);
    if (Number.isFinite(n)) sortOrder = Math.max(0, Math.min(9999, Math.floor(n)));
  } else if (existing) {
    sortOrder = existing.sortOrder;
  }

  return {
    name: clip(name, 80),
    key: key,
    subject: clip(text(subjectSource) || (existing ? existing.subject : "Collections letter — Invoice {invoiceId}"), 240),
    greeting: clip(text(greetingSource) || "Dear Accounts Payable,", 240),
    paragraphs: paragraphs,
    closing: clip(String(closingSource == null ? "" : closingSource), 1000) || "Sincerely,\nCollections\nMCubed Collections",
    active: active,
    sortOrder: sortOrder,
  };
}

export function isLetterTypeWriteError(
  value: LetterTypeWrite | { error: string }
): value is { error: string } {
  return !!(value as { error?: string }).error;
}

export function wantsAllLetterTypes(searchParams: URLSearchParams | null | undefined): boolean {
  if (!searchParams) return false;
  const raw = String(searchParams.get("all") || searchParams.get("includeInactive") || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "all";
}
