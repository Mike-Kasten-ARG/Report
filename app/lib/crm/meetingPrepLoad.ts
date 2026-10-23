/**
 * Server loader for get_crm_meeting_prep / GET meeting-prep.
 * Reuses account-prep loaders + warehouse quotes for a recent buy signal.
 * Fail-soft per source. Never ALTER NTE_*.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import { loadCrmAccountPrep, resolveCrmPrepAccount } from "./accountPrepLoad";
import { listCrmQuotes } from "./opportunities";
import {
  buildMeetingPrepContext,
  pickMeetingBuySignal,
  quotesToBuySignal,
  varianceToBuySignal,
  type CrmMeetingPrepContext,
  type CrmMeetingPrepSourceStatus,
} from "./meetingPrep";

export type LoadCrmMeetingPrepOpts = {
  request: Request;
  tenantId: string;
  companyTag: string | null;
  tenantScope?: { tenantTags?: string[] | null } | null;
  accountId: string;
  opportunityName?: string | null;
  followUpAt?: string | null;
  salesman?: string | null;
  scope?: CrmBookScope | null;
};

function sourceStatus(ok: boolean, empty: boolean): CrmMeetingPrepSourceStatus {
  if (!ok) return "error";
  return empty ? "empty" : "ok";
}

export async function loadCrmMeetingPrep(opts: LoadCrmMeetingPrepOpts): Promise<
  | { ok: false; error: string }
  | { ok: true; context: CrmMeetingPrepContext }
> {
  const accountId = String(opts.accountId || "").trim();
  if (!accountId) return { ok: false, error: "An account is required to prep this meeting." };

  const quotesP = listCrmQuotes({
    tenantId: opts.tenantId,
    companyTag: opts.companyTag,
    q: accountId,
    status: "converted",
    limit: 40,
    scope: opts.scope,
  }).then(
    function (loaded) {
      return { ok: true as const, quotes: loaded.quotes };
    },
    function () {
      return { ok: false as const, quotes: [] };
    }
  );

  const [prep, account, firstQuotes] = await Promise.all([
    loadCrmAccountPrep({
      request: opts.request,
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      tenantScope: opts.tenantScope || null,
      accountId: accountId,
      scope: opts.scope,
    }),
    resolveCrmPrepAccount({
      tenantId: opts.tenantId,
      companyTag: opts.companyTag,
      accountId: accountId,
      scope: opts.scope,
    }),
    quotesP,
  ]);
  if (!prep.ok) {
    return { ok: false, error: prep.error.replace("talk track", "meeting Brief") };
  }
  if (!account) return { ok: false, error: "Account not found" };

  const inform = String(account.informCustomerId || account.accountNumber || account.nteCustomerId || accountId).trim();
  let quoteStatus: CrmMeetingPrepSourceStatus = sourceStatus(firstQuotes.ok, !quotesToBuySignal(firstQuotes.quotes));
  let quoteBuy = quotesToBuySignal(firstQuotes.quotes);
  if (!quoteBuy && inform && inform !== accountId) {
    try {
      const loaded = await listCrmQuotes({
        tenantId: opts.tenantId,
        companyTag: opts.companyTag,
        q: inform,
        status: "converted",
        limit: 40,
        scope: opts.scope,
      });
      quoteBuy = quotesToBuySignal(loaded.quotes);
      quoteStatus = sourceStatus(true, !quoteBuy);
    } catch {
      quoteStatus = firstQuotes.ok ? "empty" : "error";
    }
  }

  const varianceBuy = varianceToBuySignal(prep.context.input.variance);
  const buy = pickMeetingBuySignal({ quotes: quoteBuy, variance: varianceBuy });
  const buyStatus: CrmMeetingPrepSourceStatus = buy
    ? "ok"
    : quoteStatus === "error" && prep.context.sources.variance === "error"
      ? "error"
      : "empty";

  return {
    ok: true,
    context: buildMeetingPrepContext({
      accountId: account.nteCustomerId || accountId,
      account: {
        nteCustomerId: account.nteCustomerId,
        name: account.name,
        accountNumber: account.accountNumber,
        informCustomerId: account.informCustomerId,
        creditHold: account.creditHold,
      },
      salesman: opts.salesman || account.salesman || null,
      creditHold: account.creditHold === true,
      opportunityName: opts.opportunityName,
      followUpAt: opts.followUpAt,
      lastTouchAt: account.lastTouchAt || null,
      buy: buy,
      variance: prep.context.input.variance,
      openOpps: prep.context.input.openOpps,
      lastActivities: prep.context.input.lastActivities,
      sources: {
        buy: buy ? "ok" : buyStatus,
        variance: prep.context.sources.variance,
        opportunities: prep.context.sources.opportunities,
        activities: prep.context.sources.activities,
      },
    }),
  };
}
