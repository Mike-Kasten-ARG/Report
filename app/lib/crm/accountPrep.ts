/**
 * Ask Mike CRM “Prep this account” — client-safe constants + payload mount.
 * Talk-track copy comes from formatAccountTalkTrack (GTown #229). Do not rewrite it.
 * account_cust_num match keys prefer Inform cust_num text, not uuid.
 */

import { pickAccountByDemoOverlayName } from "../demo/overlay";
import { isOpenOpportunityStage, opportunityMatchesAccountKeys, parseOpportunityStage } from "./opportunityModel";
import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_GUIDANCE,
  CRM_PREP_ACCOUNT_QUESTION,
  CRM_PREP_ACCOUNT_ROUTER,
  formatAccountTalkTrack,
  isAccountTalkTrackActivityKind,
  isPrepAccountQuestion,
  type AccountTalkTrack,
  type AccountTalkTrackActivity,
  type AccountTalkTrackInput,
  type AccountTalkTrackOpp,
  type AccountTalkTrackVariance,
} from "./accountTalkTrack";
import { crmAccountHref, crmAccountVarianceApiHref } from "./accountsRoutes";
import { accountActivitiesApiHref } from "./activitiesMvpModel";
import { crmOpportunitiesApiHref, crmOpportunityHref } from "./opportunityRoutes";

export {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_GUIDANCE,
  CRM_PREP_ACCOUNT_QUESTION,
  CRM_PREP_ACCOUNT_ROUTER,
  formatAccountTalkTrack,
  isPrepAccountQuestion,
};

const PREP_NOTE_LEAK_RE =
  /\bPTP\b|promise[- ]to[- ]pay|aging bucket|collection letter|dunning|past[- ]due invoice/i;

export const CRM_ACCOUNT_PREP_CHIP_LABEL = CRM_PREP_ACCOUNT_CHIP_LABEL;
export const CRM_ACCOUNT_PREP_QUESTION = CRM_PREP_ACCOUNT_QUESTION;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CrmAccountPrepSourceStatus = "ok" | "empty" | "error" | "skipped";

export type CrmAccountPrepAccount = {
  nteCustomerId?: string | null;
  name?: string | null;
  accountNumber?: string | null;
  informCustomerId?: string | null;
  creditHold?: boolean | null;
};

export type CrmAccountPrepSources = {
  variance: CrmAccountPrepSourceStatus;
  opportunities: CrmAccountPrepSourceStatus;
  activities: CrmAccountPrepSourceStatus;
};

export type CrmAccountPrepContext = {
  accountId: string;
  input: AccountTalkTrackInput;
  talkTrack: AccountTalkTrack;
  sources: CrmAccountPrepSources;
  sourceNote: string;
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

function exactCrmPrepAccountIdMatch(
  row: CrmAccountPrepAccount & { nteCustomerId?: string | null },
  key: string
): boolean {
  const needle = text(key);
  return (
    text(row.nteCustomerId) === needle ||
    text(row.informCustomerId) === needle ||
    text(row.accountNumber) === needle
  );
}

/** Id match first. When Demo is on, overlay/display names beat a raw Inform fuzzy hit. */
export function pickResolvedCrmPrepAccount<T extends CrmAccountPrepAccount>(
  listed: T[] | null | undefined,
  key: string,
  demoMode?: boolean
): T | null {
  const needle = text(key);
  const rows = Array.isArray(listed) ? listed : [];
  if (!needle) return null;
  for (let i = 0; i < rows.length; i++) {
    if (exactCrmPrepAccountIdMatch(rows[i], needle)) return rows[i];
  }
  if (demoMode) {
    return pickAccountByDemoOverlayName(rows, needle);
  }
  return rows[0] || null;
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
    informCustomerId?: string | null;
    accountNumber?: string | null;
  }> | null,
  keys: string[]
): AccountTalkTrackOpp[] {
  const list = Array.isArray(rows) ? rows : [];
  const open: AccountTalkTrackOpp[] = [];
  const accountKeys = Array.isArray(keys) ? keys : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const stage = parseOpportunityStage(row.stage);
    if (!isOpenOpportunityStage(stage)) continue;
    if (accountKeys.length && !opportunityMatchesAccountKeys(row, accountKeys)) continue;
    open.push({
      name: text(row.name) || null,
      stage: stage,
      amount: asNumber(row.amount),
    });
  }
  return open;
}

export function isPrepActivityLeak(value: unknown): boolean {
  return PREP_NOTE_LEAK_RE.test(text(value));
}

export function filterPrepActivities(rows?: AccountTalkTrackActivity[] | null): AccountTalkTrackActivity[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: AccountTalkTrackActivity[] = [];
  for (let i = 0; i < list.length && out.length < 5; i++) {
    const row = list[i];
    const kind = text(row && row.kind) || "note";
    if (!isAccountTalkTrackActivityKind(kind)) continue;
    const takeaway = text(row && row.takeaway) || text(row && row.subject) || text(row && row.body);
    if (!takeaway || isPrepActivityLeak(takeaway)) continue;
    out.push({
      kind: kind,
      takeaway: takeaway,
      subject: text(row && row.subject) || null,
      body: text(row && row.body) || null,
      at: text(row && row.at) || null,
    });
  }
  return out;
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
  const mapped: AccountTalkTrackActivity[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    mapped.push({
      kind: text(row.kind) || text(row.type) || "note",
      takeaway: text(row.body) || text(row.subject) || null,
      subject: text(row.subject) || null,
      body: text(row.body) || null,
      at: text(row.at) || text(row.createdAt) || text(row.followUpAt) || null,
    });
  }
  return filterPrepActivities(mapped);
}

export function accountPrepSourceNote(sources?: CrmAccountPrepSources | null): string {
  const src = sources || { variance: "empty", opportunities: "empty", activities: "empty" };
  const bits: string[] = [];
  if (src.variance === "error") bits.push("Variance unavailable");
  else if (src.variance === "empty" || src.variance === "skipped") bits.push("No variance");
  if (src.opportunities === "error") bits.push("Open opps unavailable");
  else if (src.opportunities === "empty") bits.push("No open opps");
  if (src.activities === "error") bits.push("CRM notes unavailable");
  else if (src.activities === "empty") bits.push("No CRM notes");
  if (!bits.length) return "";
  return bits.join(" · ") + ". Skip those beats.";
}

export function sanitizeAccountPrepContext(raw: unknown): CrmAccountPrepContext | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<CrmAccountPrepContext> & {
    input?: AccountTalkTrackInput | null;
    sources?: CrmAccountPrepSources | null;
  };
  const accountId = text(row.accountId) || text(row.input && row.input.accountId);
  if (!accountId) return null;
  const sources: CrmAccountPrepSources = {
    variance: row.sources && row.sources.variance ? row.sources.variance : "empty",
    opportunities: row.sources && row.sources.opportunities ? row.sources.opportunities : "empty",
    activities: row.sources && row.sources.activities ? row.sources.activities : "empty",
  };
  return buildAccountPrepContext({
    accountId: accountId,
    account: {
      nteCustomerId: accountId,
      name: row.input && row.input.accountLabel,
    },
    variance: row.input && row.input.variance ? row.input.variance : null,
    openOpps: row.input && row.input.openOpps ? row.input.openOpps : [],
    lastActivities: row.input && (row.input.lastActivities || row.input.lastNotes) ? row.input.lastActivities || row.input.lastNotes : [],
    sources: sources,
  });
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
    lastActivities: filterPrepActivities(opts.lastActivities),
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
  const sources = opts.sources || { variance: "empty", opportunities: "empty", activities: "empty" };
  return {
    accountId: id,
    input: input,
    talkTrack: talkTrack,
    sources: sources,
    sourceNote: accountPrepSourceNote(sources),
    hrefs: {
      account: crmAccountHref(id),
      variance: crmAccountVarianceApiHref(id),
      opportunities: crmOpportunitiesApiHref({ accountKeys: crmAccountPrepMatchKeys(opts.account, id) }),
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
