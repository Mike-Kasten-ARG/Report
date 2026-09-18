/**
 * Ask Mike CRM “Prep this account” — client-safe constants + payload mount.
 * Talk-track copy comes from formatAccountTalkTrack (GTown #229). Do not rewrite it.
 * account_cust_num match keys prefer Inform cust_num text, not uuid.
 */

import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_QUESTION,
  CRM_PREP_ACCOUNT_ROUTER,
  formatAccountTalkTrack,
  isPrepAccountQuestion,
  type AccountTalkTrack,
  type AccountTalkTrackActivity,
  type AccountTalkTrackInput,
  type AccountTalkTrackOpp,
  type AccountTalkTrackVariance,
} from "./accountTalkTrack";
import { crmAccountHref, crmAccountVarianceApiHref } from "./accountsRoutes";
import { accountActivitiesApiHref } from "./activitiesMvpModel";
import { CRM_OPPORTUNITIES_API_HREF, crmOpportunityHref } from "./opportunityRoutes";

export {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_QUESTION,
  CRM_PREP_ACCOUNT_ROUTER,
  formatAccountTalkTrack,
  isPrepAccountQuestion,
};

export const CRM_ACCOUNT_PREP_CHIP_LABEL = CRM_PREP_ACCOUNT_CHIP_LABEL;
export const CRM_ACCOUNT_PREP_QUESTION = CRM_PREP_ACCOUNT_QUESTION;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CRM_PREP_SEED_CUST_NUMS = ["0000238", "0000189", "0004399", "0004764", "0000137"] as const;

export type CrmAccountPrepSourceStatus = "ok" | "empty" | "error" | "skipped";

export type CrmAccountPrepAccount = {
  nteCustomerId?: string | null;
  name?: string | null;
  accountNumber?: string | null;
  informCustomerId?: string | null;
  creditHold?: boolean | null;
};

export type CrmAccountPrepContext = {
  accountId: string;
  input: AccountTalkTrackInput;
  talkTrack: AccountTalkTrack;
  sources: {
    variance: CrmAccountPrepSourceStatus;
    opportunities: CrmAccountPrepSourceStatus;
    activities: CrmAccountPrepSourceStatus;
  };
  hrefs: {
    account: string;
    variance: string;
    opportunities: string;
    activities: string;
  };
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Inform cust_num text first; keep nteCustomerId only as a legacy activity-row alias. */
export function crmAccountPrepMatchKeys(account?: CrmAccountPrepAccount | null, accountId?: string | null): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  function add(raw: unknown, preferInform: boolean) {
    const value = text(raw);
    if (!value || seen[value]) return;
    if (preferInform && isUuid(value)) return;
    seen[value] = true;
    out.push(value);
  }
  add(account && account.informCustomerId, true);
  add(account && account.accountNumber, true);
  add(accountId, true);
  add(account && account.nteCustomerId, false);
  add(accountId, false);
  return out;
}

export function isCrmAccountPrepQuestion(question: string): boolean {
  return isPrepAccountQuestion(question);
}

export function crmAskStartersIncludePrep(accountId?: string | null): boolean {
  return !!text(accountId);
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function variancePayloadToTalkInput(payload: {
  customerTotal?: {
    direction?: string | null;
    ytd?: unknown;
    lytd?: unknown;
    delta?: unknown;
    pct?: unknown;
  } | null;
  period?: { currentKind?: string | null } | null;
  products?: Array<{
    label?: string | null;
    sku?: string | null;
    productLine?: string | null;
    ytd?: unknown;
    lytd?: unknown;
    delta?: unknown;
    direction?: string | null;
  }> | null;
  error?: string | null;
} | null): AccountTalkTrackVariance | null {
  if (!payload || payload.error) return null;
  const total = payload.customerTotal || {};
  const ytd = asNumber(total.ytd);
  const lytd = asNumber(total.lytd);
  const delta = asNumber(total.delta);
  const pct = asNumber(total.pct);
  const direction = text(total.direction).toLowerCase();
  const products = Array.isArray(payload.products) ? payload.products : [];
  let driver = "";
  let driverDelta: number | null = null;
  for (let i = 0; i < products.length; i++) {
    const row = products[i];
    if (text(row.direction) !== "down") continue;
    const label = text(row.label) || text(row.sku) || text(row.productLine);
    if (!label) continue;
    driver = label;
    driverDelta = asNumber(row.delta);
    break;
  }
  if (!direction && ytd == null && lytd == null && delta == null && pct == null && !driver) return null;
  const currentKind = text(payload.period && payload.period.currentKind) === "MTD" ? "MTD" : "YTD";
  return {
    direction: direction === "up" || direction === "down" || direction === "flat" ? direction : null,
    ytd: ytd,
    lytd: lytd,
    delta: delta,
    pct: pct,
    currentKind: currentKind,
    driver: driver || null,
    driverDelta: driverDelta,
    topDownLine: driver ? { label: driver, delta: driverDelta } : null,
  };
}

export function opportunitiesToTalkInput(
  rows: Array<{
    name?: string | null;
    stage?: string | null;
    amount?: number | null;
    nteCustomerId?: string | null;
  }> | null,
  keys: string[]
): AccountTalkTrackOpp[] {
  const list = Array.isArray(rows) ? rows : [];
  const open: AccountTalkTrackOpp[] = [];
  const keySet: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) keySet[keys[i]] = true;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const stage = text(row.stage);
    if (stage && stage !== "Lead" && stage !== "Quote") continue;
    const nte = text(row.nteCustomerId);
    if (keys.length && nte && !keySet[nte]) continue;
    open.push({
      name: text(row.name) || null,
      stage: stage || null,
      amount: asNumber(row.amount),
    });
  }
  return open;
}

export function activitiesToTalkInput(
  rows: Array<{
    type?: string | null;
    kind?: string | null;
    body?: string | null;
    subject?: string | null;
    createdAt?: string | null;
    followUpAt?: string | null;
    at?: string | null;
  }> | null
): AccountTalkTrackActivity[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: AccountTalkTrackActivity[] = [];
  for (let i = 0; i < list.length && out.length < 5; i++) {
    const row = list[i];
    out.push({
      kind: text(row.kind) || text(row.type) || "note",
      takeaway: text(row.body) || text(row.subject) || null,
      subject: text(row.subject) || null,
      body: text(row.body) || null,
      at: text(row.at) || text(row.createdAt) || text(row.followUpAt) || null,
    });
  }
  return out;
}

export function buildAccountPrepInput(opts: {
  accountId?: string | null;
  account?: CrmAccountPrepAccount | null;
  variance?: AccountTalkTrackVariance | null;
  openOpps?: AccountTalkTrackOpp[] | null;
  lastActivities?: AccountTalkTrackActivity[] | null;
}): AccountTalkTrackInput {
  const account = opts.account || {};
  const accountId = text(opts.accountId) || text(account.nteCustomerId) || text(account.informCustomerId);
  return {
    accountId: accountId || null,
    accountLabel: text(account.name) || accountId || null,
    variance: opts.variance || null,
    openOpps: Array.isArray(opts.openOpps) ? opts.openOpps : [],
    lastActivities: Array.isArray(opts.lastActivities) ? opts.lastActivities : [],
  };
}

export function mountAccountPrepTalkTrack(input: AccountTalkTrackInput): AccountTalkTrack {
  return formatAccountTalkTrack(input);
}

export function buildAccountPrepContext(opts: {
  accountId: string;
  account?: CrmAccountPrepAccount | null;
  variance?: AccountTalkTrackVariance | null;
  openOpps?: AccountTalkTrackOpp[] | null;
  lastActivities?: AccountTalkTrackActivity[] | null;
  sources?: CrmAccountPrepContext["sources"];
}): CrmAccountPrepContext {
  const input = buildAccountPrepInput(opts);
  const talkTrack = mountAccountPrepTalkTrack(input);
  const id = text(opts.accountId) || text(input.accountId);
  return {
    accountId: id,
    input: input,
    talkTrack: talkTrack,
    sources: opts.sources || { variance: "empty", opportunities: "empty", activities: "empty" },
    hrefs: {
      account: crmAccountHref(id),
      variance: crmAccountVarianceApiHref(id),
      opportunities: CRM_OPPORTUNITIES_API_HREF + (id ? "?q=" + encodeURIComponent(id) : ""),
      activities: accountActivitiesApiHref(id),
    },
  };
}

export function accountPrepHrefs(accountId: string) {
  return {
    account: crmAccountHref(accountId),
    opportunity: crmOpportunityHref(),
  };
}
