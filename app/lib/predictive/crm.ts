/**
 * Ask Mike CRM Predict runner — same PredictResult contract as BI runPredictions.
 * Loads CRM rows via existing readers (SELECT only). Not BI sales. Not Collections.
 * Off Hermes B2B. Does not touch list-page cores.
 */

import { listCrmAccounts } from "../crm/accounts";
import { resolveCrmPredictTenants } from "../crm/accountsModel";
import { loadCrmContacts } from "../crm/contacts";
import { listCrmOpportunities, listCrmQuotes } from "../crm/opportunities";
import { listCrmProspects } from "../crm/prospects";
import {
  predictCrmAccountHold,
  predictCrmContactGap,
  predictCrmPipelineSlip,
  predictCrmProspectStall,
  predictCrmQuoteExpiry,
  todayYmd,
} from "./crmPredict";
import { emptyGroup, flattenGroups } from "./rules";
import type { PredictContext, Prediction, PredictorGroup, PredictorId, PredictResult } from "./types";
import { CRM_PREDICT_DISCLAIMER, CRM_PREDICTORS } from "./types";

function groupOf(type: PredictorId, items: Prediction[], skipReason: string | null): PredictorGroup {
  const base = emptyGroup(type, skipReason);
  base.items = items;
  base.skipped = !!skipReason;
  base.skipReason = skipReason;
  return base;
}

async function safeItems(label: string, run: () => Promise<Prediction[]>): Promise<{ items: Prediction[]; skipReason: string | null }> {
  try {
    return { items: await run(), skipReason: null };
  } catch (e: any) {
    const msg = e && e.message ? String(e.message) : "failed";
    return { items: [], skipReason: label + ": " + msg };
  }
}

export async function runCrmPredictions(ctx: PredictContext): Promise<PredictResult> {
  const asOf = todayYmd();
  const skipped: PredictorGroup[] = [];
  const predictScope = resolveCrmPredictTenants({
    companyTag: ctx.companyTag,
    tenantId: ctx.tenantId,
    tenantTags: ctx.tenantTags,
    tenantIds: ctx.tenantIds,
  });
  const tenantId = predictScope.ok ? predictScope.tenantId : "";
  if (!tenantId) {
    const reason = predictScope.ok ? "Select a tenant" : predictScope.error;
    for (let i = 0; i < CRM_PREDICTORS.length; i++) {
      skipped.push(groupOf(CRM_PREDICTORS[i].id, [], reason));
    }
    return {
      asOf: asOf,
      labeled: true,
      disclaimer: CRM_PREDICT_DISCLAIMER,
      groups: skipped,
      predictions: [],
    };
  }

  const [oppsLoaded, quotesLoaded, accountsLoaded, prospectsLoaded, contactsLoaded] = await Promise.all([
    listCrmOpportunities({ tenantId: tenantId, limit: 400, scope: ctx.scope }).catch(function (e: any) {
      return { error: e && e.message ? String(e.message) : "opportunities failed", opportunities: [] as any[] };
    }),
    listCrmQuotes({ tenantId: tenantId, companyTag: ctx.companyTag, limit: 200, scope: ctx.scope }).catch(function (e: any) {
      return { error: e && e.message ? String(e.message) : "quotes failed", quotes: [] as any[] };
    }),
    listCrmAccounts({ tenantId: tenantId, companyTag: ctx.companyTag, limit: 200, lite: true, scope: ctx.scope }).catch(function (e: any) {
      return { error: e && e.message ? String(e.message) : "accounts failed", accounts: [] as any[] };
    }),
    listCrmProspects({ tenantId: tenantId, limit: 80 }).catch(function (e: any) {
      return { error: e && e.message ? String(e.message) : "prospects failed", prospects: [] as any[] };
    }),
    loadCrmContacts({
      partyType: "",
      contactType: "",
      name: "",
      email: "",
      q: "",
      nteCustomerId: "",
      page: 1,
      pageSize: 80,
      lite: true,
      tenantId: tenantId,
      scope: ctx.scope,
    }).catch(function (e: any) {
      return { error: e && e.message ? String(e.message) : "contacts failed", contacts: [] as any[] };
    }),
  ]);

  const opportunities = Array.isArray((oppsLoaded as any).opportunities) ? (oppsLoaded as any).opportunities : [];
  const quotes = Array.isArray((quotesLoaded as any).quotes) ? (quotesLoaded as any).quotes : [];
  const accounts = Array.isArray((accountsLoaded as any).accounts)
    ? (accountsLoaded as any).accounts
    : Array.isArray(accountsLoaded)
      ? accountsLoaded
      : [];
  const prospects = Array.isArray((prospectsLoaded as any).prospects) ? (prospectsLoaded as any).prospects : [];
  const contacts = Array.isArray((contactsLoaded as any).contacts) ? (contactsLoaded as any).contacts : [];

  const slip = (oppsLoaded as any).error
    ? { items: [] as Prediction[], skipReason: String((oppsLoaded as any).error) }
    : await safeItems("pipeline", async function () {
        return predictCrmPipelineSlip(opportunities, asOf);
      });
  const expiry = (quotesLoaded as any).error
    ? { items: [] as Prediction[], skipReason: String((quotesLoaded as any).error) }
    : await safeItems("quotes", async function () {
        return predictCrmQuoteExpiry(quotes, asOf);
      });
  const hold = (accountsLoaded as any).error
    ? { items: [] as Prediction[], skipReason: String((accountsLoaded as any).error) }
    : await safeItems("accounts", async function () {
        return predictCrmAccountHold(accounts, opportunities);
      });
  const stall = (prospectsLoaded as any).error
    ? { items: [] as Prediction[], skipReason: String((prospectsLoaded as any).error) }
    : await safeItems("prospects", async function () {
        return predictCrmProspectStall(prospects, asOf);
      });
  const gap =
    (contactsLoaded as any).error && (oppsLoaded as any).error
      ? { items: [] as Prediction[], skipReason: String((contactsLoaded as any).error || (oppsLoaded as any).error) }
      : await safeItems("contacts", async function () {
          return predictCrmContactGap(opportunities, contacts);
        });

  const groups = [
    groupOf("crm_pipeline_slip", slip.items, slip.skipReason),
    groupOf("crm_quote_expiry", expiry.items, expiry.skipReason),
    groupOf("crm_account_hold", hold.items, hold.skipReason),
    groupOf("crm_prospect_stall", stall.items, stall.skipReason),
    groupOf("crm_contact_gap", gap.items, gap.skipReason),
  ];

  return {
    asOf: asOf,
    labeled: true,
    disclaimer: CRM_PREDICT_DISCLAIMER,
    groups: groups,
    predictions: flattenGroups(groups),
  };
}
