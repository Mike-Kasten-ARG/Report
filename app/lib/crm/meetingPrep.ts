/**
 * Ask Mike CRM “Prep this meeting” — client-safe constants + Brief payload mount.
 * Reuses account-prep converters. Meeting Brief copy comes from formatMeetingBrief.
 */

import {
  activitiesToTalkInput,
  crmAccountPrepMatchKeys,
  filterPrepActivities,
  opportunitiesToTalkInput,
  variancePayloadToTalkInput,
  type CrmAccountPrepAccount,
  type CrmAccountPrepSourceStatus,
} from "./accountPrep";
import { crmAccountHref, crmAccountMeetingPrepApiHref, crmAccountVarianceApiHref } from "./accountsRoutes";
import { accountActivitiesApiHref } from "./activitiesMvpModel";
import {
  CRM_PREP_MEETING_CHIP_LABEL,
  CRM_PREP_MEETING_GUIDANCE,
  CRM_PREP_MEETING_QUESTION,
  CRM_PREP_MEETING_ROUTER,
  formatMeetingBrief,
  isPrepMeetingQuestion,
  namedAccountFromPrepMeetingQuestion,
  type MeetingBrief,
  type MeetingBriefInput,
  type MeetingBuySignal,
} from "./meetingBrief";
import { crmOpportunitiesApiHref, CRM_QUOTES_HREF } from "./opportunityRoutes";

export {
  CRM_PREP_MEETING_CHIP_LABEL,
  CRM_PREP_MEETING_GUIDANCE,
  CRM_PREP_MEETING_QUESTION,
  CRM_PREP_MEETING_ROUTER,
  formatMeetingBrief,
  isPrepMeetingQuestion,
  namedAccountFromPrepMeetingQuestion,
};

export const CRM_MEETING_PREP_CHIP_LABEL = CRM_PREP_MEETING_CHIP_LABEL;
export const CRM_MEETING_PREP_QUESTION = CRM_PREP_MEETING_QUESTION;

export type CrmMeetingPrepSourceStatus = CrmAccountPrepSourceStatus;

export type CrmMeetingPrepSources = {
  buy: CrmMeetingPrepSourceStatus;
  variance: CrmMeetingPrepSourceStatus;
  opportunities: CrmMeetingPrepSourceStatus;
  activities: CrmMeetingPrepSourceStatus;
};

export type CrmMeetingPrepContext = {
  nteCustomerId: string;
  accountId: string;
  accountName: string;
  informCustomerId: string;
  salesman: string;
  creditHold: boolean;
  headline: string;
  text: string;
  brief: MeetingBrief;
  input: MeetingBriefInput;
  sources: CrmMeetingPrepSources;
  sourceNote: string;
  hrefs: {
    account: string;
    meetingPrep: string;
    variance: string;
    opportunities: string;
    activities: string;
    quotes: string;
  };
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isCrmMeetingPrepQuestion(question: string): boolean {
  return isPrepMeetingQuestion(question);
}

export function quotesToBuySignal(
  rows?: Array<{
    quoteNumber?: string | null;
    name?: string | null;
    amount?: number | null;
    status?: string | null;
    converted?: boolean | null;
    soOrderNum?: string | null;
    convertedEntryDate?: string | null;
    quoteDate?: string | null;
    createdAt?: string | null;
  }> | null
): MeetingBuySignal | null {
  const list = Array.isArray(rows) ? rows : [];
  let best: MeetingBuySignal | null = null;
  let bestStamp = "";
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const converted = row.converted === true || text(row.status).toLowerCase() === "converted" || !!text(row.soOrderNum);
    if (!converted) continue;
    const stamp = text(row.convertedEntryDate) || text(row.quoteDate) || text(row.createdAt);
    const signal: MeetingBuySignal = {
      kind: text(row.soOrderNum) ? "booked_so" : "converted_quote",
      label: text(row.quoteNumber) || text(row.name) || text(row.soOrderNum) || null,
      amount: asNumber(row.amount),
      at: stamp || null,
      soOrderNum: text(row.soOrderNum) || null,
    };
    if (!best || (stamp && (!bestStamp || stamp > bestStamp))) {
      best = signal;
      bestStamp = stamp;
    }
  }
  return best;
}

export function varianceToBuySignal(variance?: AccountTalkTrackish | null, invoices?: number | null): MeetingBuySignal | null {
  if (!variance) return null;
  const ytd = asNumber(variance.ytd);
  const invoicesN = asNumber(invoices != null ? invoices : variance.invoices);
  const product = text(variance.driver) || text(variance.topDownLine && variance.topDownLine.label);
  if (ytd == null && invoicesN == null && !product) return null;
  if ((ytd == null || ytd <= 0) && (invoicesN == null || invoicesN <= 0) && !product) return null;
  return {
    kind: "ytd_invoices",
    amount: ytd,
    invoices: invoicesN,
    product: product || null,
  };
}

type AccountTalkTrackish = {
  ytd?: number | null;
  invoices?: number | null;
  driver?: string | null;
  topDownLine?: { label?: string | null } | null;
};

export function pickMeetingBuySignal(opts: {
  quotes?: MeetingBuySignal | null;
  variance?: MeetingBuySignal | null;
}): MeetingBuySignal | null {
  if (opts.quotes) return opts.quotes;
  return opts.variance || null;
}

export function meetingPrepSourceNote(sources?: CrmMeetingPrepSources | null): string {
  const src = sources || { buy: "empty", variance: "empty", opportunities: "empty", activities: "empty" };
  const bits: string[] = [];
  if (src.buy === "error") bits.push("Recent buy unavailable");
  else if (src.buy === "empty" || src.buy === "skipped") bits.push("No recent buy");
  if (src.variance === "error") bits.push("Variance unavailable");
  else if (src.variance === "empty" || src.variance === "skipped") bits.push("No variance");
  if (src.opportunities === "error") bits.push("Open opps unavailable");
  else if (src.opportunities === "empty") bits.push("No open opps");
  if (src.activities === "error") bits.push("Last touch unavailable");
  else if (src.activities === "empty") bits.push("No last touch");
  if (!bits.length) return "";
  return bits.join(" · ") + ". Those lines are skipped.";
}

export function buildMeetingPrepInput(opts: {
  accountId?: string | null;
  account?: CrmAccountPrepAccount | null;
  salesman?: string | null;
  creditHold?: boolean | null;
  opportunityName?: string | null;
  followUpAt?: string | null;
  lastTouchAt?: string | null;
  buy?: MeetingBuySignal | null;
  variance?: MeetingBriefInput["variance"];
  openOpps?: MeetingBriefInput["openOpps"];
  lastActivities?: MeetingBriefInput["lastActivities"];
}): MeetingBriefInput {
  const account = opts.account || {};
  const accountId = text(opts.accountId) || text(account.nteCustomerId) || text(account.informCustomerId);
  const name = text(account.name) || accountId;
  return {
    accountId: accountId || null,
    accountLabel: name || null,
    accountName: name || null,
    salesman: text(opts.salesman) || null,
    creditHold: opts.creditHold === true,
    opportunityName: text(opts.opportunityName) || null,
    followUpAt: text(opts.followUpAt) || null,
    lastTouchAt: text(opts.lastTouchAt) || null,
    buy: opts.buy || null,
    variance: opts.variance || null,
    openOpps: Array.isArray(opts.openOpps) ? opts.openOpps : [],
    lastActivities: filterPrepActivities(opts.lastActivities),
  };
}

export function buildMeetingPrepContext(opts: {
  accountId: string;
  account?: CrmAccountPrepAccount | null;
  salesman?: string | null;
  creditHold?: boolean | null;
  opportunityName?: string | null;
  followUpAt?: string | null;
  lastTouchAt?: string | null;
  buy?: MeetingBuySignal | null;
  variance?: MeetingBriefInput["variance"];
  openOpps?: MeetingBriefInput["openOpps"];
  lastActivities?: MeetingBriefInput["lastActivities"];
  sources?: CrmMeetingPrepSources;
}): CrmMeetingPrepContext {
  const input = buildMeetingPrepInput(opts);
  const brief = formatMeetingBrief(input);
  const id = text(opts.accountId) || text(input.accountId);
  const sources = opts.sources || {
    buy: "empty",
    variance: "empty",
    opportunities: "empty",
    activities: "empty",
  };
  const accountName = text(input.accountName) || id;
  return {
    nteCustomerId: id,
    accountId: id,
    accountName: accountName,
    informCustomerId: text(opts.account && opts.account.informCustomerId),
    salesman: text(opts.salesman),
    creditHold: opts.creditHold === true,
    headline: brief.opener,
    text: brief.text,
    brief: brief,
    input: input,
    sources: sources,
    sourceNote: meetingPrepSourceNote(sources),
    hrefs: {
      account: crmAccountHref(id),
      meetingPrep: crmAccountMeetingPrepApiHref(id),
      variance: crmAccountVarianceApiHref(id),
      opportunities: crmOpportunitiesApiHref({
        accountKeys: crmAccountPrepMatchKeys(opts.account, id),
      }),
      activities: accountActivitiesApiHref(id),
      quotes: CRM_QUOTES_HREF,
    },
  };
}

export function sanitizeMeetingPrepContext(raw: unknown): CrmMeetingPrepContext | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<CrmMeetingPrepContext> & {
    input?: MeetingBriefInput | null;
    sources?: CrmMeetingPrepSources | null;
  };
  const accountId = text(row.accountId) || text(row.nteCustomerId) || text(row.input && row.input.accountId);
  if (!accountId) return null;
  const sources: CrmMeetingPrepSources = {
    buy: row.sources && row.sources.buy ? row.sources.buy : "empty",
    variance: row.sources && row.sources.variance ? row.sources.variance : "empty",
    opportunities: row.sources && row.sources.opportunities ? row.sources.opportunities : "empty",
    activities: row.sources && row.sources.activities ? row.sources.activities : "empty",
  };
  return buildMeetingPrepContext({
    accountId: accountId,
    account: {
      nteCustomerId: accountId,
      name: text(row.accountName) || text(row.input && row.input.accountName) || text(row.input && row.input.accountLabel),
      informCustomerId: text(row.informCustomerId),
    },
    salesman: text(row.salesman) || text(row.input && row.input.salesman),
    creditHold: row.creditHold === true || (row.input && row.input.creditHold === true),
    opportunityName: text(row.input && row.input.opportunityName),
    followUpAt: text(row.input && row.input.followUpAt),
    lastTouchAt: text(row.input && row.input.lastTouchAt),
    buy: row.input && row.input.buy ? row.input.buy : null,
    variance: row.input && row.input.variance ? row.input.variance : null,
    openOpps: row.input && row.input.openOpps ? row.input.openOpps : [],
    lastActivities: row.input && (row.input.lastActivities || row.input.lastNotes) ? row.input.lastActivities || row.input.lastNotes : [],
    sources: sources,
  });
}

export {
  activitiesToTalkInput,
  opportunitiesToTalkInput,
  variancePayloadToTalkInput,
};
