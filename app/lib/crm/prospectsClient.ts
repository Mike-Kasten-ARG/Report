import type { CrmProspect } from "./prospectModel";
import { CRM_PROSPECT_STORAGE } from "./prospectModel";
import { CRM_PROSPECTS_API_HREF, crmProspectApiHref, crmProspectHref } from "./prospectRoutes";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function normalizeCrmProspect(value: unknown): CrmProspect | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = text(row.id);
  const companyName = text(row.companyName != null ? row.companyName : row.company_name);
  if (!id || !companyName) return null;
  const convertedNteCustomerId = text(
    row.convertedNteCustomerId != null ? row.convertedNteCustomerId : row.converted_nte_customer_id
  );
  return {
    id: id,
    tenantId: text(row.tenantId != null ? row.tenantId : row.tenant_id),
    companyName: companyName,
    contactName: text(row.contactName != null ? row.contactName : row.contact_name),
    email: text(row.email),
    phone: text(row.phone),
    notes: text(row.notes),
    status: text(row.status) || "open",
    opportunityId: text(row.opportunityId != null ? row.opportunityId : row.opportunity_id),
    convertedNteCustomerId: convertedNteCustomerId,
    convertedAccountHref: text(row.convertedAccountHref != null ? row.convertedAccountHref : row.converted_account_href) || null,
    createdBy: text(row.createdBy != null ? row.createdBy : row.created_by),
    createdAt: text(row.createdAt != null ? row.createdAt : row.created_at),
    updatedAt: text(row.updatedAt != null ? row.updatedAt : row.updated_at),
    href: text(row.href) || crmProspectHref(id),
    storage: CRM_PROSPECT_STORAGE,
  };
}

export async function fetchCrmProspects(opts?: { q?: string }): Promise<{
  prospects: CrmProspect[];
  q: string;
  storage: string;
  error?: string;
}> {
  const params = new URLSearchParams();
  const q = text(opts && opts.q);
  if (q) params.set("q", q);
  const url = params.toString() ? CRM_PROSPECTS_API_HREF + "?" + params.toString() : CRM_PROSPECTS_API_HREF;
  const res = await fetch(url);
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) {
    return {
      prospects: [],
      q: q,
      storage: CRM_PROSPECT_STORAGE,
      error: text(data.error) || "Failed to load prospects",
    };
  }
  const rows = Array.isArray(data.prospects) ? data.prospects : [];
  const prospects: CrmProspect[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mapped = normalizeCrmProspect(rows[i]);
    if (mapped) prospects.push(mapped);
  }
  return {
    prospects: prospects,
    q: text(data.q) || q,
    storage: text(data.storage) || CRM_PROSPECT_STORAGE,
  };
}

export async function createCrmProspectRequest(body: {
  contactName: string;
  companyName: string;
  email: string;
  phone: string;
  notes: string;
}): Promise<{ prospect: CrmProspect | null; error?: string }> {
  const res = await fetch(CRM_PROSPECTS_API_HREF, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) {
    return { prospect: null, error: text(data.error) || "Failed to create prospect" };
  }
  return { prospect: normalizeCrmProspect(data.prospect) };
}

export { crmProspectApiHref };
