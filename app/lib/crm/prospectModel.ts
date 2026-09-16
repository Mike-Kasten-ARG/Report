/**
 * Path B prospect records on existing public.crm_prospects (Hermes applied).
 * Do not CREATE. Do not INSERT into crm_opportunities.
 */

import { crmAccountHref } from "./accountsRoutes";
import { crmProspectHref } from "./prospectRoutes";

export const CRM_PROSPECT_STORAGE = "crm_prospects" as const;
export const CRM_PROSPECT_STATUS_OPEN = "open";
export const CRM_PROSPECTS_TABLE = "public.crm_prospects";

export type CrmProspectWrite = {
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  notes: string;
};

export type CrmProspect = {
  id: string;
  tenantId: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  notes: string;
  status: string;
  opportunityId: string;
  convertedNteCustomerId: string;
  convertedAccountHref: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  href: string;
  storage: typeof CRM_PROSPECT_STORAGE;
};

export type ProspectWriteParseError = { error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function textField(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value == null ? "" : value).trim();
}

function oneLine(value: unknown): string {
  return textField(value).replace(/\s+/g, " ");
}

export function emptyToNull(value: unknown): string | null {
  const text = textField(value);
  return text ? text : null;
}

export function isProspectWriteParseError(value: unknown): value is ProspectWriteParseError {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value as object);
  return keys.length === 1 && keys[0] === "error" && typeof (value as { error: unknown }).error === "string";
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
  if (!companyName) {
    return { error: "company/account name is required" };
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

export function prospectMatchesQuery(
  row: Pick<CrmProspect, "contactName" | "companyName" | "email" | "phone" | "notes" | "status">,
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
    row.status.toLowerCase().indexOf(needle) >= 0
  );
}

export function mapCrmProspectRow(row: Record<string, unknown> | null | undefined): CrmProspect | null {
  if (!row) return null;
  const id = textField(row.id);
  const companyName = textField(row.company_name != null ? row.company_name : row.companyName);
  if (!id || !companyName) return null;
  const convertedNteCustomerId = textField(
    row.converted_nte_customer_id != null ? row.converted_nte_customer_id : row.convertedNteCustomerId
  );
  return {
    id: id,
    tenantId: textField(row.tenant_id != null ? row.tenant_id : row.tenantId),
    companyName: companyName,
    contactName: textField(row.contact_name != null ? row.contact_name : row.contactName),
    email: textField(row.email),
    phone: textField(row.phone),
    notes: textField(row.notes),
    status: textField(row.status) || CRM_PROSPECT_STATUS_OPEN,
    opportunityId: textField(row.opportunity_id != null ? row.opportunity_id : row.opportunityId),
    convertedNteCustomerId: convertedNteCustomerId,
    convertedAccountHref: convertedNteCustomerId ? crmAccountHref(convertedNteCustomerId) : null,
    createdBy: textField(row.created_by != null ? row.created_by : row.createdBy),
    createdAt: textField(row.created_at != null ? row.created_at : row.createdAt),
    updatedAt: textField(row.updated_at != null ? row.updated_at : row.updatedAt),
    href: crmProspectHref(id),
    storage: CRM_PROSPECT_STORAGE,
  };
}
