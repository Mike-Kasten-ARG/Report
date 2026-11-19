/**
 * Server loader for get_crm_account_prep.
 * Reuses account / variance / opportunities / crm_activities loaders.
 * account_cust_num is Inform cust_num text — match aliases, never require uuid.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import { pickAccountByDemoOverlayName } from "../demo/overlay";
import { sessionDemoEnabled } from "../demo/session";
import { getCrmAccount, listCrmAccounts } from "./accounts";
import type { CrmAccount } from "./accountsModel";
import { crmCollectionsCustomerId } from "./collectionsBridge";
import { listCrmFollowUps } from "./activitiesMvp";
import { sortFollowUpsNewestFirst } from "./activitiesMvpModel";
import { listCrmOpportunities } from "./opportunities";
import { isOpenOpportunityStage, opportunityMatchesAccountKeys, parseOpportunityStage } from "./opportunityModel";
import { loadCustomerVariance } from "../mikes360/loadCustomerVariance";
import { filterVarianceRows } from "../mikes360/customerVariance";
import {
  activitiesToTalkInput,
  buildAccountPrepContext,
  crmAccountPrepMatchKeys,
  opportunitiesToTalkInput,
  pickResolvedCrmPrepAccount,
  variancePayloadToTalkInput,
  type CrmAccountPrepAccount,
  type CrmAccountPrepContext,
  type CrmAccountPrepSourceStatus,
} from "./accountPrep";

export type LoadCrmAccountPrepOpts = {
  request: Request;
  tenantId: string;
  companyTag: string | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  accountId: string;
  scope: CrmBookScope;
};

function asAccount(row: CrmAccount | null): CrmAccountPrepAccount | null {
  if (!row) return null;
  return {
    nteCustomerId: row.nteCustomerId,
    name: row.name,
    accountNumber: row.accountNumber,
    informCustomerId: row.informCustomerId,
  };
}

export async function resolveCrmPrepAccount(opts: {
  tenantId: string;
  companyTag?: string | null;
  accountId: string;
  demoMode?: boolean;
  scope: CrmBookScope;
}): Promise<CrmAccount | null> {
  const key = String(opts.accountId || "").trim();
  if (!key) return null;
  if (!opts.scope) return null;
  const direct = await getCrmAccount({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    nteCustomerId: key,
    scope: opts.scope,
  });
  if (direct) return direct;
  const listed = await listCrmAccounts({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    q: key,
    limit: 40,
    scope: opts.scope,
  });
  const demoMode = opts.demoMode == null ? await sessionDemoEnabled() : !!opts.demoMode;
  const fromListed = pickResolvedCrmPrepAccount(listed, key, demoMode);
  if (fromListed) return fromListed;
  if (demoMode) {
    const book = await listCrmAccounts({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      q: "",
      limit: 500,
      scope: opts.scope,
    });
    const fromOverlay = pickAccountByDemoOverlayName(book, key);
    if (fromOverlay) return fromOverlay;
  }
  return listed[0] || null;
}

function sourceStatus(ok: boolean, empty: boolean): CrmAccountPrepSourceStatus {
  if (!ok) return "error";
  return empty ? "empty" : "ok";
}

export async function loadCrmAccountPrep(opts: LoadCrmAccountPrepOpts): Promise<
  | { ok: false; error: string }
  | { ok: true; context: CrmAccountPrepContext }
> {
  const accountId = String(opts.accountId || "").trim();
  if (!accountId) return { ok: false, error: "An account is required to prep a talk track." };

  const account = await resolveCrmPrepAccount({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    accountId: accountId,
    scope: opts.scope,
  });
  if (!account) return { ok: false, error: "Account not found" };

  const keys = crmAccountPrepMatchKeys(account, accountId);
  const inform = crmCollectionsCustomerId(account) || account.informCustomerId || account.accountNumber;

  let varianceStatus: CrmAccountPrepSourceStatus = "skipped";
  let variance = null;
  if (inform) {
    try {
      const payload = await loadCustomerVariance({
        request: opts.request,
        companyTag: opts.companyTag,
        tenantScope: opts.tenantScope || null,
        customer: inform,
      });
      if (payload && Array.isArray(payload.products) && payload.products.length) {
        payload.products = filterVarianceRows(payload.products, "down").concat(
          payload.products.filter(function (row) {
            return row.direction !== "down";
          })
        );
      }
      variance = variancePayloadToTalkInput(payload);
      varianceStatus = sourceStatus(true, !variance);
    } catch {
      varianceStatus = "error";
    }
  } else {
    varianceStatus = "empty";
  }

  let oppStatus: CrmAccountPrepSourceStatus = "error";
  let openOpps = opportunitiesToTalkInput([], keys);
  try {
    const loaded = await listCrmOpportunities({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      accountKeys: keys,
      limit: 80,
      scope: opts.scope,
    });
    const scoped = loaded.opportunities.filter(function (row) {
      return opportunityMatchesAccountKeys(row, keys);
    });
    const open = scoped.filter(function (row) {
      return isOpenOpportunityStage(row.stage) || isOpenOpportunityStage(parseOpportunityStage(row.stageRaw));
    });
    openOpps = opportunitiesToTalkInput(open, keys);
    oppStatus = sourceStatus(true, !openOpps.length);
  } catch {
    oppStatus = "error";
  }

  let actStatus: CrmAccountPrepSourceStatus = "error";
  let lastActivities = activitiesToTalkInput([]);
  try {
    const rows = await listCrmFollowUps({
      tenantId: opts.tenantId,
      accountCustNums: keys,
      accountCustNum: keys[0] || accountId,
      limit: 40,
      scope: opts.scope,
    });
    lastActivities = activitiesToTalkInput(sortFollowUpsNewestFirst(rows).slice(0, 5));
    actStatus = sourceStatus(true, !lastActivities.length);
  } catch {
    actStatus = "error";
  }

  return {
    ok: true,
    context: buildAccountPrepContext({
      accountId: account.nteCustomerId || accountId,
      account: asAccount(account),
      variance: variance,
      openOpps: openOpps,
      lastActivities: lastActivities,
      sources: { variance: varianceStatus, opportunities: oppStatus, activities: actStatus },
    }),
  };
}
