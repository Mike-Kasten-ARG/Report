/**
 * Path A prospect persistence: Lead-stage public.crm_opportunities.
 * Account link: unique exact match on nte_customer name or account number.
 * Unmatched company stays in opportunity name + notes with nte_customer_id null.
 */

import { listCrmAccounts } from "./accounts";
import { createCrmOpportunity, getCrmOpportunity, listCrmOpportunities } from "./opportunities";
import {
  CRM_PROSPECT_STAGE,
  CRM_PROSPECT_STORAGE,
  matchAccountByNameOrNumber,
  prospectFromOpportunity,
  prospectMatchesQuery,
  toOpportunityWrite,
  type CrmProspect,
  type CrmProspectWrite,
  type ProspectAccountCandidate,
} from "./prospectModel";

export type { CrmProspect, CrmProspectWrite } from "./prospectModel";
export { CRM_PROSPECT_STAGE, CRM_PROSPECT_STORAGE } from "./prospectModel";

async function matchTenantAccount(opts: {
  tenantId: string;
  companyName: string;
}): Promise<ProspectAccountCandidate | null> {
  const companyName = String(opts.companyName || "").trim();
  if (!companyName) return null;
  let accounts: ProspectAccountCandidate[] = [];
  try {
    const listed = await listCrmAccounts({ tenantId: opts.tenantId, q: companyName, limit: 200 });
    accounts = listed.map(function (account) {
      return {
        nteCustomerId: account.nteCustomerId,
        name: account.name,
        accountNumber: account.accountNumber,
      };
    });
  } catch {
    return null;
  }
  return matchAccountByNameOrNumber(companyName, accounts);
}

export async function listCrmProspects(opts: { tenantId: string; q?: string | null; limit?: number }): Promise<{
  prospects: CrmProspect[];
  storage: typeof CRM_PROSPECT_STORAGE;
  stage: typeof CRM_PROSPECT_STAGE;
  source: Awaited<ReturnType<typeof listCrmOpportunities>>["source"];
}> {
  const data = await listCrmOpportunities({
    tenantId: opts.tenantId,
    q: "",
    stage: CRM_PROSPECT_STAGE,
    limit: opts.limit,
  });
  let prospects: CrmProspect[] = [];
  for (let i = 0; i < data.opportunities.length; i++) {
    const mapped = prospectFromOpportunity(data.opportunities[i], CRM_PROSPECT_STORAGE);
    if (mapped) prospects.push(mapped);
  }
  const q = String(opts.q == null ? "" : opts.q).trim();
  if (q) {
    prospects = prospects.filter(function (row) {
      return prospectMatchesQuery(row, q);
    });
  }
  return {
    prospects: prospects,
    storage: CRM_PROSPECT_STORAGE,
    stage: CRM_PROSPECT_STAGE,
    source: data.source,
  };
}

export async function getCrmProspect(opts: { tenantId: string; prospectId: string }): Promise<{
  prospect: CrmProspect;
  storage: typeof CRM_PROSPECT_STORAGE;
  source: {
    env: "CRM_DATABASE_URL";
    opportunitiesTable: string;
    quotesTable: string;
    opportunityColumns: string[];
    quoteColumns: string[];
  };
} | null> {
  const data = await getCrmOpportunity({ tenantId: opts.tenantId, opportunityId: opts.prospectId });
  if (!data) return null;
  const prospect = prospectFromOpportunity(data.opportunity, CRM_PROSPECT_STORAGE);
  if (!prospect) return null;
  return {
    prospect: prospect,
    storage: CRM_PROSPECT_STORAGE,
    source: data.source,
  };
}

export async function createCrmProspect(opts: { tenantId: string; write: CrmProspectWrite }): Promise<{
  prospect: CrmProspect;
  storage: typeof CRM_PROSPECT_STORAGE;
  accountMatch: "linked" | "unmatched";
  source: Awaited<ReturnType<typeof createCrmOpportunity>>["source"];
}> {
  const match = await matchTenantAccount({ tenantId: opts.tenantId, companyName: opts.write.companyName });
  const write = toOpportunityWrite(opts.write, match);
  const created = await createCrmOpportunity({ tenantId: opts.tenantId, write: write });
  const prospect = prospectFromOpportunity(created.opportunity, CRM_PROSPECT_STORAGE);
  if (!prospect) throw new Error("Created prospect could not be loaded");
  return {
    prospect: prospect,
    storage: CRM_PROSPECT_STORAGE,
    accountMatch: match ? "linked" : "unmatched",
    source: created.source,
  };
}
