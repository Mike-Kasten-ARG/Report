import type { CrmProspect } from "./prospectModel";
import { CRM_PROSPECTS_API_HREF, crmProspectApiHref } from "./prospectRoutes";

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
  if (!id) return null;
  const nteCustomerId = text(row.nteCustomerId != null ? row.nteCustomerId : row.nte_customer_id);
  const accountMatchRaw = text(row.accountMatch).toLowerCase();
  return {
    id: id,
    contactName: text(row.contactName != null ? row.contactName : row.contact_name),
    companyName: text(row.companyName != null ? row.companyName : row.company_name),
    email: text(row.email),
    phone: text(row.phone),
    notes: text(row.notes),
    stage: text(row.stage) || "Lead",
    nteCustomerId: nteCustomerId,
    accountName: text(row.accountName != null ? row.accountName : row.account_name),
    accountHref: text(row.accountHref != null ? row.accountHref : row.account_href) || null,
    accountMatch: accountMatchRaw === "linked" ? "linked" : "unmatched",
    opportunityName: text(row.opportunityName != null ? row.opportunityName : row.opportunity_name),
    opportunityHref: text(row.opportunityHref != null ? row.opportunityHref : row.opportunity_href),
    href: text(row.href),
    storage: text(row.storage) === "crm_prospects" ? "crm_prospects" : "crm_opportunities",
    createdAt: text(row.createdAt != null ? row.createdAt : row.created_at),
    updatedAt: text(row.updatedAt != null ? row.updatedAt : row.updated_at),
  };
}

export async function fetchCrmProspects(opts?: { q?: string }): Promise<{
  prospects: CrmProspect[];
  q: string;
  storage: string;
  stage: string;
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
      storage: "crm_opportunities",
      stage: "Lead",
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
    storage: text(data.storage) || "crm_opportunities",
    stage: text(data.stage) || "Lead",
  };
}

export async function fetchCrmProspect(id: string): Promise<{ prospect: CrmProspect | null; error?: string }> {
  const res = await fetch(crmProspectApiHref(id));
  const data = await res.json().catch(function () {
    return {};
  });
  if (!res.ok) {
    return { prospect: null, error: text(data.error) || "Failed to load prospect" };
  }
  return { prospect: normalizeCrmProspect(data.prospect) };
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
