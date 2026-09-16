/**
 * Path A prospect records are Lead-stage rows on public.crm_opportunities.
 * UI + API speak prospect fields; storage can swap to crm_prospects if Hermes
 * confirms Path B. Do not CREATE crm_prospects from this app.
 */

import { crmOpportunityAccountHref, crmOpportunityHref } from "./opportunityRoutes";
import { textField, type CrmOpportunity } from "./opportunityModel";
import { crmProspectHref } from "./prospectRoutes";

export const CRM_PROSPECT_STAGE = "Lead";
export const CRM_PROSPECT_STORAGE_A = "crm_opportunities" as const;
export const CRM_PROSPECT_STORAGE_B = "crm_prospects" as const;
export const CRM_PROSPECT_STORAGE = CRM_PROSPECT_STORAGE_A;
export type CrmProspectStorage = typeof CRM_PROSPECT_STORAGE_A | typeof CRM_PROSPECT_STORAGE_B;

export const PROSPECT_NOTES_BEGIN = "[crm-prospect v1]";
export const PROSPECT_NOTES_END = "[/crm-prospect]";

export type CrmProspectAccountMatch = "linked" | "unmatched";

export type CrmProspectWrite = {
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  notes: string;
};

export type CrmProspect = {
  id: string;
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  notes: string;
  stage: string;
  nteCustomerId: string;
  accountName: string;
  accountHref: string | null;
  accountMatch: CrmProspectAccountMatch;
  opportunityName: string;
  opportunityHref: string;
  href: string;
  storage: CrmProspectStorage;
  createdAt: string;
  updatedAt: string;
};

export type ProspectAccountCandidate = {
  nteCustomerId: string;
  name: string;
  accountNumber: string;
};

export type ProspectWriteParseError = { error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function oneLine(value: unknown): string {
  return textField(value).replace(/\s+/g, " ");
}

export function isProspectWriteParseError(value: unknown): value is ProspectWriteParseError {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value as object);
  return keys.length === 1 && keys[0] === "error" && typeof (value as { error: unknown }).error === "string";
}

export function normalizeAccountKey(value: unknown): string {
  return oneLine(value).toLowerCase();
}

/** Unique exact match on customer name or account number. Partial hits do not auto-link. */
export function matchAccountByNameOrNumber(
  company: string,
  accounts: ProspectAccountCandidate[]
): ProspectAccountCandidate | null {
  const needle = normalizeAccountKey(company);
  if (!needle || !Array.isArray(accounts)) return null;
  const hits: ProspectAccountCandidate[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    if (!account || !textField(account.nteCustomerId)) continue;
    const nameHit = normalizeAccountKey(account.name) === needle;
    const numberHit = normalizeAccountKey(account.accountNumber) === needle;
    if (!nameHit && !numberHit) continue;
    if (seen[account.nteCustomerId]) continue;
    seen[account.nteCustomerId] = true;
    hits.push(account);
  }
  return hits.length === 1 ? hits[0] : null;
}

export function prospectOpportunityName(write: Pick<CrmProspectWrite, "contactName" | "companyName">): string {
  const company = oneLine(write.companyName);
  const contact = oneLine(write.contactName);
  if (company && contact) return company + " — " + contact;
  return company || contact || "New prospect";
}

export function encodeProspectNotes(fields: {
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  accountMatch: CrmProspectAccountMatch;
  notes: string;
}): string {
  const lines = [
    PROSPECT_NOTES_BEGIN,
    "contactName: " + oneLine(fields.contactName),
    "companyName: " + oneLine(fields.companyName),
    "email: " + oneLine(fields.email),
    "phone: " + oneLine(fields.phone),
    "accountMatch: " + (fields.accountMatch === "linked" ? "linked" : "unmatched"),
    PROSPECT_NOTES_END,
  ];
  const notes = textField(fields.notes);
  if (notes) {
    lines.push("");
    lines.push(notes);
  }
  return lines.join("\n");
}

export type DecodedProspectNotes = {
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  accountMatch: CrmProspectAccountMatch | "";
  notes: string;
  hasEnvelope: boolean;
};

export function decodeProspectNotes(raw: unknown): DecodedProspectNotes {
  const text = String(raw == null ? "" : raw);
  const begin = text.indexOf(PROSPECT_NOTES_BEGIN);
  const end = text.indexOf(PROSPECT_NOTES_END);
  if (begin < 0 || end < 0 || end <= begin) {
    return {
      contactName: "",
      companyName: "",
      email: "",
      phone: "",
      accountMatch: "",
      notes: textField(text),
      hasEnvelope: false,
    };
  }
  const block = text.slice(begin + PROSPECT_NOTES_BEGIN.length, end);
  const fields: Record<string, string> = {};
  const lines = block.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = textField(line.slice(0, colon));
    if (!key) continue;
    fields[key] = oneLine(line.slice(colon + 1));
  }
  const after = textField(text.slice(end + PROSPECT_NOTES_END.length));
  const accountMatchRaw = textField(fields.accountMatch).toLowerCase();
  return {
    contactName: textField(fields.contactName),
    companyName: textField(fields.companyName),
    email: textField(fields.email),
    phone: textField(fields.phone),
    accountMatch: accountMatchRaw === "linked" ? "linked" : accountMatchRaw === "unmatched" ? "unmatched" : "",
    notes: after,
    hasEnvelope: true,
  };
}

function splitOpportunityName(name: string): { companyName: string; contactName: string } {
  const raw = textField(name);
  const sep = " — ";
  const at = raw.indexOf(sep);
  if (at < 0) return { companyName: raw, contactName: "" };
  return {
    companyName: textField(raw.slice(0, at)),
    contactName: textField(raw.slice(at + sep.length)),
  };
}

export function prospectFromOpportunity(
  opportunity: Pick<
    CrmOpportunity,
    | "id"
    | "name"
    | "notes"
    | "stage"
    | "nteCustomerId"
    | "accountName"
    | "accountHref"
    | "createdAt"
    | "updatedAt"
  >,
  storage: CrmProspectStorage = CRM_PROSPECT_STORAGE
): CrmProspect | null {
  const id = textField(opportunity && opportunity.id);
  if (!id) return null;
  const decoded = decodeProspectNotes(opportunity.notes);
  const split = splitOpportunityName(opportunity.name);
  const nteCustomerId = textField(opportunity.nteCustomerId);
  const companyName =
    decoded.companyName || textField(opportunity.accountName) || (decoded.hasEnvelope ? "" : split.companyName);
  const contactName = decoded.contactName || (decoded.hasEnvelope ? "" : split.contactName);
  const accountMatch: CrmProspectAccountMatch = nteCustomerId
    ? "linked"
    : decoded.accountMatch === "linked"
      ? "linked"
      : "unmatched";
  return {
    id: id,
    contactName: contactName,
    companyName: companyName,
    email: decoded.email,
    phone: decoded.phone,
    notes: decoded.hasEnvelope ? decoded.notes : textField(opportunity.notes),
    stage: textField(opportunity.stage) || CRM_PROSPECT_STAGE,
    nteCustomerId: nteCustomerId,
    accountName: textField(opportunity.accountName),
    accountHref: opportunity.accountHref || crmOpportunityAccountHref(nteCustomerId),
    accountMatch: accountMatch,
    opportunityName: textField(opportunity.name),
    opportunityHref: crmOpportunityHref(id),
    href: crmProspectHref(id),
    storage: storage,
    createdAt: textField(opportunity.createdAt),
    updatedAt: textField(opportunity.updatedAt),
  };
}

export function prospectMatchesQuery(
  row: Pick<CrmProspect, "contactName" | "companyName" | "email" | "phone" | "notes" | "accountName" | "opportunityName">,
  q?: string | null
): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    row.contactName.toLowerCase().indexOf(needle) >= 0 ||
    row.companyName.toLowerCase().indexOf(needle) >= 0 ||
    row.email.toLowerCase().indexOf(needle) >= 0 ||
    row.phone.toLowerCase().indexOf(needle) >= 0 ||
    row.notes.toLowerCase().indexOf(needle) >= 0 ||
    row.accountName.toLowerCase().indexOf(needle) >= 0 ||
    row.opportunityName.toLowerCase().indexOf(needle) >= 0
  );
}

export function parseProspectWrite(body: unknown): CrmProspectWrite | ProspectWriteParseError {
  const row = asRecord(body);
  if (!row) return { error: "Invalid body" };
  const contactName = oneLine(row.contactName != null ? row.contactName : row.contact_name);
  const companyName = oneLine(
    row.companyName != null
      ? row.companyName
      : row.company_name != null
        ? row.company_name
        : row.accountName != null
          ? row.accountName
          : row.account_name
  );
  const email = oneLine(row.email);
  const phone = oneLine(row.phone);
  const notes = textField(row.notes);
  if (!contactName && !companyName) {
    return { error: "contact name or company/account name is required" };
  }
  if (email && !EMAIL_RE.test(email)) {
    return { error: "email is invalid" };
  }
  return {
    contactName: contactName,
    companyName: companyName,
    email: email,
    phone: phone,
    notes: notes,
  };
}

export function toOpportunityWrite(
  write: CrmProspectWrite,
  match: ProspectAccountCandidate | null
): {
  name: string;
  stage: typeof CRM_PROSPECT_STAGE;
  nteCustomerId: string;
  contactId: string;
  amount: null;
  closeDate: string;
  probability: null;
  owner: string;
  notes: string;
  lostReason: string;
} {
  const accountMatch: CrmProspectAccountMatch = match ? "linked" : "unmatched";
  return {
    name: prospectOpportunityName(write),
    stage: CRM_PROSPECT_STAGE,
    nteCustomerId: match ? match.nteCustomerId : "",
    contactId: "",
    amount: null,
    closeDate: "",
    probability: null,
    owner: "",
    notes: encodeProspectNotes({
      contactName: write.contactName,
      companyName: write.companyName,
      email: write.email,
      phone: write.phone,
      accountMatch: accountMatch,
      notes: write.notes,
    }),
    lostReason: "",
  };
}
