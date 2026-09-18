/**
 * Account-detail Prep chip: fetch existing CRM APIs, mount GTown talk-track, open Ask Mike.
 * Fail soft if one source errors. No new page. No commissions.
 */

import { crmAccountApiHref, crmAccountVarianceApiHref } from "./accountsRoutes";
import { accountActivitiesApiHref } from "./activitiesMvpModel";
import { CRM_OPPORTUNITIES_API_HREF } from "./opportunityRoutes";
import {
  activitiesToTalkInput,
  buildAccountPrepContext,
  CRM_ACCOUNT_PREP_QUESTION,
  crmAccountPrepMatchKeys,
  opportunitiesToTalkInput,
  sanitizeAccountPrepContext,
  variancePayloadToTalkInput,
  type CrmAccountPrepAccount,
  type CrmAccountPrepContext,
  type CrmAccountPrepSourceStatus,
} from "./accountPrep";

export { CRM_ACCOUNT_PREP_CHIP_LABEL, CRM_ACCOUNT_PREP_QUESTION } from "./accountPrep";

function statusFrom(ok: boolean, empty: boolean): CrmAccountPrepSourceStatus {
  if (!ok) return "error";
  return empty ? "empty" : "ok";
}

async function readJson(url: string): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(function () {
      return {};
    });
    return { ok: res.ok, data: data };
  } catch {
    return { ok: false, data: {} };
  }
}

export async function fetchCrmAccountPrepContext(accountId: string): Promise<CrmAccountPrepContext> {
  const id = String(accountId || "").trim();
  const accountRes = await readJson(crmAccountApiHref(id));
  const account: CrmAccountPrepAccount | null =
    accountRes.ok && accountRes.data && (accountRes.data.account || accountRes.data.nteCustomerId)
      ? accountRes.data.account || accountRes.data
      : { nteCustomerId: id };

  const keys = crmAccountPrepMatchKeys(account, id);
  const inform = String((account && (account.informCustomerId || account.accountNumber)) || "").trim();
  const varianceAccountId = String((account && account.nteCustomerId) || id).trim() || id;

  const settled = await Promise.allSettled([
    readJson(crmAccountVarianceApiHref(varianceAccountId)),
    readJson(CRM_OPPORTUNITIES_API_HREF + "?q=" + encodeURIComponent(inform || id)),
    readJson(accountActivitiesApiHref(id) + "?limit=8"),
    inform && inform !== id ? readJson(accountActivitiesApiHref(inform) + "?limit=8") : Promise.resolve({ ok: false, data: {} }),
  ]);

  const varianceRes = settled[0].status === "fulfilled" ? settled[0].value : { ok: false, data: {} };
  const oppRes = settled[1].status === "fulfilled" ? settled[1].value : { ok: false, data: {} };
  const actRes = settled[2].status === "fulfilled" ? settled[2].value : { ok: false, data: {} };
  const actInform = settled[3].status === "fulfilled" ? settled[3].value : { ok: false, data: {} };

  const variance = variancePayloadToTalkInput(varianceRes.ok ? varianceRes.data : null);
  const openOpps = opportunitiesToTalkInput(
    oppRes.ok && Array.isArray(oppRes.data.opportunities) ? oppRes.data.opportunities : [],
    keys
  );
  const notes = []
    .concat(actRes.ok && Array.isArray(actRes.data.activities) ? actRes.data.activities : [])
    .concat(actInform.ok && Array.isArray(actInform.data.activities) ? actInform.data.activities : []);
  const lastActivities = activitiesToTalkInput(notes);

  const context = buildAccountPrepContext({
    accountId: id,
    account: account,
    variance: variance,
    openOpps: openOpps,
    lastActivities: lastActivities,
    sources: {
      variance: statusFrom(varianceRes.ok, !variance),
      opportunities: statusFrom(oppRes.ok, !openOpps.length),
      activities: statusFrom(actRes.ok || actInform.ok, !lastActivities.length),
    },
  });
  return sanitizeAccountPrepContext(context) || context;
}

export function crmAccountPrepAskQuestion(): string {
  return CRM_ACCOUNT_PREP_QUESTION;
}
