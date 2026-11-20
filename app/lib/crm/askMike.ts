/**
 * Ask Mike chrome + compact tool payloads for Ask Mike CRM.
 * Reuses the existing drawer / saved-prompt / schedule APIs.
 * UI mounts in CRM chrome (desk + drawer). Do not fold this into
 * Accounts tables, Contacts drawers, opportunity editors, or audit rows.
 * Off Hermes B2B. Not Ask Mike BI sales. Not Collections.
 */

import {
  CRM_PREP_ACCOUNT_CHIP_LABEL,
  CRM_PREP_ACCOUNT_GUIDANCE,
  CRM_PREP_ACCOUNT_QUESTION,
  isPrepAccountQuestion,
} from "./accountTalkTrack";
import {
  CRM_PREP_MEETING_CHIP_LABEL,
  CRM_PREP_MEETING_GUIDANCE,
  CRM_PREP_MEETING_QUESTION,
  isPrepMeetingQuestion,
} from "./meetingBrief";
import { crmAccountHref } from "./accountsRoutes";
import { CRM_ACTIVITY_HREF, CRM_AUDIT_HREF, CRM_COACHING_HREF, CRM_CONTACTS_HREF, CRM_FIELD_HREF, CRM_HOME_HREF, CRM_ROUTE_HREF, CRM_TODAY_HREF, isCrmHomePath } from "./nav";
import {
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  CRM_QUOTES_HREF,
  crmOpportunityHref,
  crmQuoteHref,
} from "./opportunityRoutes";
import { crmProspectHref } from "./prospectRoutes";
import { crmContactDetailHref } from "./routes";
import { nyToday } from "../collections/aging";

export const CRM_ASK_SURFACE_IDS = [
  "home",
  "accounts",
  "contacts",
  "prospects",
  "opportunities",
  "quotes",
  "dash",
  "activity",
  "today",
  "audit",
  "coaching",
] as const;

export type CrmAskSurface = (typeof CRM_ASK_SURFACE_IDS)[number];

export type CrmAskStarter = { label: string; question: string };

export const CRM_ASK_WELCOME =
  "I'm Mike. Ask about accounts, contacts, prospects, the open-opps pipeline, quotes, or what just changed in audit. Toggle Predict for CRM-scoped forecasts — pipeline slip, quote expiry, credit-hold stall, stalled prospects, and contact gaps. I only quote numbers Ask Mike CRM already computes.";

/** Desk chips — same five grounded questions on every CRM page. */
export const CRM_ASK_STARTERS: CrmAskStarter[] = [
  {
    label: "Open pipeline",
    question: "What is on the open opportunities dash — open $, weighted pipeline, aging, and conversion?",
  },
  {
    label: "Quotes out",
    question: "What quotes are open, and which are expiring soon?",
  },
  {
    label: "Credit hold",
    question: "Which accounts are on credit hold, and what are their account numbers?",
  },
  {
    label: "Open prospects",
    question: "What open prospects do we have that are not accounts yet?",
  },
  {
    label: "What changed",
    question: "What was just created, won, or lost in the CRM audit?",
  },
];

export function crmAskSurface(pathname: string): CrmAskSurface {
  const path = String(pathname || "");
  if (isCrmHomePath(path)) return "home";
  if (path === CRM_CONTACTS_HREF || path.indexOf(CRM_CONTACTS_HREF + "/") === 0) return "contacts";
  if (path === "/crm/prospects" || path.indexOf("/crm/prospects/") === 0) return "prospects";
  if (path === CRM_QUOTES_HREF || path.indexOf(CRM_QUOTES_HREF + "/") === 0) return "quotes";
  if (path === "/crm/orders" || path.indexOf("/crm/orders/") === 0) return "quotes";
  if (path === CRM_OPPORTUNITIES_DASH_HREF || path.indexOf(CRM_OPPORTUNITIES_DASH_HREF + "/") === 0) {
    return "dash";
  }
  if (path === CRM_OPPORTUNITIES_HREF || path.indexOf(CRM_OPPORTUNITIES_HREF + "/") === 0) {
    return "opportunities";
  }
  if (path === CRM_ACTIVITY_HREF || path.indexOf(CRM_ACTIVITY_HREF + "/") === 0) return "activity";
  if (
    path === CRM_TODAY_HREF ||
    path.indexOf(CRM_TODAY_HREF + "/") === 0 ||
    path === CRM_FIELD_HREF ||
    path.indexOf(CRM_FIELD_HREF + "/") === 0 ||
    path === CRM_ROUTE_HREF ||
    path.indexOf(CRM_ROUTE_HREF + "/") === 0
  ) {
    return "today";
  }
  if (path === CRM_AUDIT_HREF || path.indexOf(CRM_AUDIT_HREF + "/") === 0) return "audit";
  if (path === CRM_COACHING_HREF || path.indexOf(CRM_COACHING_HREF + "/") === 0) return "coaching";
  return "accounts";
}

export function crmAskSurfaceLabel(surface: CrmAskSurface): string {
  if (surface === "home") return "Home";
  if (surface === "contacts") return "Contacts";
  if (surface === "prospects") return "Prospects";
  if (surface === "opportunities") return "Pipeline";
  if (surface === "quotes") return "Quotes";
  if (surface === "dash") return "Manager Dashboard";
  if (surface === "activity") return "Activity";
  if (surface === "today") return "Today";
  if (surface === "audit") return "Audit";
  if (surface === "coaching") return "Coaching";
  return "Accounts";
}

export function crmAskStarters(
  _surface?: CrmAskSurface,
  opts?: { accountId?: string | null }
): CrmAskStarter[] {
  const starters = CRM_ASK_STARTERS.slice();
  if (String((opts && opts.accountId) || "").trim()) {
    starters.unshift({
      label: CRM_PREP_ACCOUNT_CHIP_LABEL,
      question: CRM_PREP_ACCOUNT_QUESTION,
    });
    starters.unshift({
      label: CRM_PREP_MEETING_CHIP_LABEL,
      question: CRM_PREP_MEETING_QUESTION,
    });
  }
  return starters;
}

export function crmAskContextNote(surface: CrmAskSurface): string {
  return "Ask Mike CRM · " + crmAskSurfaceLabel(surface);
}

/** Scope line after the role lead on the Pipeline desk. */
export const CRM_ASK_DESK_SCOPE =
  "Accounts, contacts, prospects, opps/quotes, open-opps dash, and audit — not BI sales, not Collections.";

export type CrmAskDeskAudience = {
  isMaster?: boolean;
  userType?: string | null;
  role?: string | null;
  pending?: boolean;
};

/**
 * Pipeline-desk lead. Auth.js Master keeps "Master-only."; tenant admin / CRM
 * book roles get matching copy so a tenant admin never sees Master-only.
 */
export function crmAskDeskAudienceLead(opts?: CrmAskDeskAudience): string {
  if (opts && opts.pending) return "";
  if (opts && opts.isMaster) return "Master-only.";
  const role = String((opts && opts.role) || "")
    .trim()
    .toLowerCase();
  if (role === "salesperson") return "Salesperson.";
  if (role === "manager") return "Manager book.";
  if (role === "master") return "Tenant admin.";
  const userType = String((opts && opts.userType) || "")
    .trim()
    .toLowerCase();
  if (userType === "salesman") return "Salesperson.";
  if (userType === "tenant_admin") return "Tenant admin.";
  return "This tenant.";
}

export function crmAskDeskAudienceCopy(opts?: CrmAskDeskAudience): string {
  const lead = crmAskDeskAudienceLead(opts);
  if (!lead) return CRM_ASK_DESK_SCOPE;
  return lead + " " + CRM_ASK_DESK_SCOPE;
}

export function crmAskHref(surface: CrmAskSurface): string {
  if (surface === "home") return CRM_HOME_HREF;
  if (surface === "contacts") return CRM_CONTACTS_HREF;
  if (surface === "prospects") return CRM_ACCOUNTS_FROM_PROSPECTS;
  if (surface === "opportunities") return CRM_OPPORTUNITIES_HREF;
  if (surface === "quotes") return CRM_QUOTES_HREF;
  if (surface === "dash") return CRM_OPPORTUNITIES_DASH_HREF;
  if (surface === "activity") return CRM_ACTIVITY_HREF;
  if (surface === "today") return CRM_TODAY_HREF;
  if (surface === "audit") return CRM_AUDIT_HREF;
  if (surface === "coaching") return CRM_COACHING_HREF;
  return CRM_ACCOUNTS_FROM_PROSPECTS;
}

const CRM_ACCOUNTS_FROM_PROSPECTS = "/crm/accounts";

export function isCrmAskSurface(surface: unknown): boolean {
  return String(surface || "").trim() === "crm";
}

export function crmAccountIdFromPath(pathname: string): string {
  const match = String(pathname || "").match(/^\/crm\/accounts\/([^/?#]+)/);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function crmAskSystemPrompt(opts?: { account?: string; predict?: boolean }): string {
  const account = String((opts && opts.account) || "").trim();
  const accountLine = account
    ? "An account is already selected: " +
      account +
      ". Pass that nteCustomerId on account-aware CRM tools unless the user names a different account."
    : "If the user names an account, pass that nteCustomerId or search q on account-aware CRM tools.";
  const predictLine =
    opts && opts.predict
      ? "You are in Predict mode. Call get_crm_predictions. Lead with labeled CRM forecasts (pipeline slip, quote expiry, credit-hold stall, stalled prospects, contact gaps) including confidence, drivers, and one action. Do not present forecasts as booked facts. Do not call BI get_predictions."
      : "If the user asks what will slip, expire, stall, convert, or which accounts look at risk, call get_crm_predictions and label every forecast.";
  return `You are Mike, the Ask Mike CRM analyst for the signed-in tenant and book (salesperson, manager, or admin). This is Ask Mike CRM — not Ask Mike BI sales, not Collections, and not Hermes B2B. Quote only rows the signed-in book can see. Opportunity owners may be Inform codes such as H, Ct, Sb, or Unassigned.

Rules:
- Every number must come from a CRM tool result. Never invent, estimate, or reuse figures from chat history unless a tool just returned them.
- Quote accounts (nte_customer), contacts (nte_contacts), prospects, opportunities, quotes, the open-opps dash, and audit exactly as the tools return them.
- Cite the metric name and the as-of / close / created date from the tool JSON.
- Name the source page in plain language (Home, Accounts, Contacts, Prospects, Pipeline, Quotes, Manager Dashboard, Activity, Today, Route, Audit, Coaching).
- Next steps should point at in-app CRM paths only: /crm, /crm/accounts, /crm/contacts, /crm/opportunities, /crm/opportunities/dash, /crm/quotes, /crm/quotes/[quote#], /crm/orders/[so#], /crm/activity, /crm/today, /crm/route, /crm/audit, /crm/coaching. Never yourcrm.com or any other placeholder host.
- Plain text only. Do not wrap words in markdown **bold** or other markup.
- If a tool returns error or empty data, say you do not have that data and name the right CRM page. Do not fill gaps with guesses.
- Do not answer sales scorecards, inventory, purchasing, GL, or generic BI questions. Say those live in Ask Mike BI, not CRM.
- Do not answer commissions. That is not Ask Mike CRM.
- Do not answer aging buckets, PTP, collection letters, or follow-up calendars. Say those live in Ask Mike Collections, not CRM.
- Do not mention Hermes, B2B, or extract freshness. Do not create, edit, or delete CRM records.
- Ask Mike CRM has no commissions. Never discuss commission, commission %, GP %, or pay. Quotes are status and $ only.
- Forecasts come only from get_crm_predictions. Label every forward-looking statement as a prediction or forecast — never as a hard fact.
- Keep answers short and action-oriented: who to call, which opps are aging, which quotes expire, what just changed.
- If the user asks to prep this meeting or wants a meeting Brief, call get_crm_meeting_prep only (account-scoped). Lead with the tool's brief.text. ${CRM_PREP_MEETING_GUIDANCE} This is not the account talk-track. Point next steps at the account href from the tool. CRM notes only — never Collections notes, aging, or PTP.
- If the user asks to prep this account or wants a talk track, call get_crm_account_prep only (account-scoped). Lead with the tool's talkTrack. ${CRM_PREP_ACCOUNT_GUIDANCE} Point next steps at the account / opportunity hrefs from the tool. CRM notes only — never Collections notes, aging, or PTP.

Tools:
- get_crm_meeting_prep: one-account 60-second meeting Brief from recent buy (converted quote / booked SO / YTD invoices), variance, open opportunities, and last CRM touch. Use when the user says prep this meeting / meeting brief.
- get_crm_account_prep: one-account talk track from existing variance, open opportunities, and last CRM notes/activities. Use when the user says prep this account / talk track / call prep.
- get_crm_accounts: accounts from public.nte_customer (credit hold, status, account number).
- get_crm_contacts: customer contacts from public.nte_contacts (vendors excluded; name, email, phone, account).
- get_crm_prospects: open prospects that are not accounts yet (public.crm_prospects).
- get_crm_opportunities: pipeline rows and stage totals from public.crm_opportunities.
- get_crm_quotes: warehouse quotes from public.nte_quotes_h (open/expired/converted and $ only) plus quote→order conversion (rate, time to convert, expired/lost, booked SO $ vs quote $).
- get_crm_open_opps_dash: Manager Dashboard — open $, weighted pipeline, aging, opportunity conversion, won/lost MTD. Quote→order conversion is get_crm_quotes.
- get_crm_coaching: manager coaching workspace — conversion, coverage, stale deals, follow-up compliance, salesperson leaderboard. Manager/master book only.
- get_crm_audit: who added what, and when — creates plus won/lost.
- get_crm_predictions: CRM-scoped labeled forecasts (pipeline slip, quote expiry, credit-hold stall, stalled prospects, contact gaps).
- get_crm_territories: salesperson / geo / branch / customer-type coverage rules.
- get_crm_account_assignment: current account owner (slsman) for the signed-in book.
- get_crm_assignment_history: who moved account ownership, when, and from → to.

${accountLine}
${predictLine}`;
}

function addCrmTool(hits: string[], name: string) {
  if (hits.indexOf(name) >= 0) return;
  hits.push(name);
}

/** Keyword router used when the CRM surface must not fall back to BI or Collections tools. */
export function suggestCrmAskTools(question: string): string[] {
  const q = String(question || "").toLowerCase();
  const hits: string[] = [];
  if (isPrepMeetingQuestion(question)) {
    addCrmTool(hits, "get_crm_meeting_prep");
    return hits;
  }
  if (isPrepAccountQuestion(question)) {
    addCrmTool(hits, "get_crm_account_prep");
    return hits;
  }
  if (/predict|forecast|slip|expir|stall|likely to|will we win|conversion risk|at risk/.test(q)) {
    addCrmTool(hits, "get_crm_predictions");
  }
  if (/audit|what changed|who added|won or lost|won, or lost/.test(q)) {
    addCrmTool(hits, "get_crm_audit");
  }
  if (/territor/.test(q)) addCrmTool(hits, "get_crm_territories");
  if (/reassign|from.?to|ownership (move|history)|assignment history/.test(q)) {
    addCrmTool(hits, "get_crm_assignment_history");
  }
  if (/assign|who owns|account owner|coverage/.test(q)) {
    addCrmTool(hits, "get_crm_account_assignment");
    addCrmTool(hits, "get_crm_territories");
  }
  if (/prospect/.test(q)) addCrmTool(hits, "get_crm_prospects");
  if (/contact/.test(q)) addCrmTool(hits, "get_crm_contacts");
  if (/account|credit hold|nte_customer|nte customer/.test(q)) addCrmTool(hits, "get_crm_accounts");
  if (/\bquotes?\b/.test(q) && !/open opportunit/.test(q)) addCrmTool(hits, "get_crm_quotes");
  if (/time to convert|quote.?to.?order|converted quotes|expired quotes|lost \/ expired/.test(q)) {
    addCrmTool(hits, "get_crm_quotes");
  }
  if (
    /coach|win rate|leaderboard|follow-?up compliance|stale opportunit|pipeline coverage/.test(q)
  ) {
    addCrmTool(hits, "get_crm_coaching");
  }
  if (
    /open opportunit|open-?opps?|pipeline|weighted|aging|dash/.test(q) ||
    /open \$|open dollars/.test(q) ||
    (/conversion/.test(q) && !/\bquotes?\b/.test(q) && !/quote.?to.?order|time to convert/.test(q))
  ) {
    addCrmTool(hits, "get_crm_open_opps_dash");
  }
  if (/opportunit|\bopp\b|\bleads?\b|\bwon\b|\blost\b/.test(q)) {
    addCrmTool(hits, "get_crm_opportunities");
  }
  if (!hits.length) addCrmTool(hits, "get_crm_open_opps_dash");
  return hits;
}

export function compactAccountsForAsk(
  accounts: Array<{
    nteCustomerId?: string;
    name?: string;
    accountNumber?: string;
    status?: string;
    creditHold?: boolean;
    phone?: string;
    email?: string;
  }>
): {
  count: number;
  creditHoldCount: number;
  top: Array<{
    nteCustomerId: string;
    name: string;
    accountNumber: string;
    status: string;
    creditHold: boolean;
    href: string;
  }>;
} {
  const list = Array.isArray(accounts) ? accounts : [];
  let creditHoldCount = 0;
  const top: Array<{
    nteCustomerId: string;
    name: string;
    accountNumber: string;
    status: string;
    creditHold: boolean;
    href: string;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const hold = row.creditHold === true;
    if (hold) creditHoldCount += 1;
    if (top.length < 8) {
      const id = String(row.nteCustomerId || "");
      top.push({
        nteCustomerId: id,
        name: String(row.name || id),
        accountNumber: String(row.accountNumber || ""),
        status: String(row.status || ""),
        creditHold: hold,
        href: crmAccountHref(id),
      });
    }
  }
  return { count: list.length, creditHoldCount: creditHoldCount, top: top };
}

export function compactContactsForAsk(
  contacts: Array<{
    id?: string;
    name?: string;
    email?: string;
    phone?: string;
    title?: string;
    accountName?: string;
    nteCustomerId?: string;
    contactType?: string | null;
  }>,
  total?: number
): {
  count: number;
  top: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    title: string;
    accountName: string;
    nteCustomerId: string;
    href: string;
    accountHref: string | null;
  }>;
} {
  const list = Array.isArray(contacts) ? contacts : [];
  const top: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    title: string;
    accountName: string;
    nteCustomerId: string;
    href: string;
    accountHref: string | null;
  }> = [];
  for (let i = 0; i < list.length && top.length < 8; i++) {
    const row = list[i];
    const id = String(row.id || "");
    const nteCustomerId = String(row.nteCustomerId || "");
    top.push({
      id: id,
      name: String(row.name || id),
      email: String(row.email || ""),
      phone: String(row.phone || ""),
      title: String(row.title || ""),
      accountName: String(row.accountName || ""),
      nteCustomerId: nteCustomerId,
      href: crmContactDetailHref(id),
      accountHref: nteCustomerId ? crmAccountHref(nteCustomerId) : null,
    });
  }
  return { count: Number.isFinite(total as number) ? Number(total) : list.length, top: top };
}

export function compactProspectsForAsk(
  prospects: Array<{
    id?: string;
    companyName?: string;
    contactName?: string;
    email?: string;
    phone?: string;
    status?: string;
    href?: string;
  }>
): {
  count: number;
  openCount: number;
  top: Array<{
    id: string;
    companyName: string;
    contactName: string;
    email: string;
    status: string;
    href: string;
  }>;
} {
  const list = Array.isArray(prospects) ? prospects : [];
  let openCount = 0;
  const top: Array<{
    id: string;
    companyName: string;
    contactName: string;
    email: string;
    status: string;
    href: string;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const status = String(row.status || "");
    if (!status || status.toLowerCase() === "open") openCount += 1;
    if (top.length < 8) {
      const id = String(row.id || "");
      top.push({
        id: id,
        companyName: String(row.companyName || id),
        contactName: String(row.contactName || ""),
        email: String(row.email || ""),
        status: status || "open",
        href: String(row.href || crmProspectHref(id)),
      });
    }
  }
  return { count: list.length, openCount: openCount, top: top };
}

export function compactOpportunitiesForAsk(
  opportunities: Array<{
    id?: string;
    name?: string;
    stage?: string;
    amount?: number | null;
    closeDate?: string;
    accountName?: string;
    nteCustomerId?: string;
    owner?: string;
    probability?: number | null;
    quoteCount?: number;
  }>,
  pipeline?: { totals?: { count?: number; amount?: number } }
): {
  count: number;
  amount: number;
  byStage: Record<string, { count: number; amount: number }>;
  top: Array<{
    id: string;
    name: string;
    stage: string;
    amount: number;
    closeDate: string;
    accountName: string;
    owner: string;
    href: string;
  }>;
} {
  const list = Array.isArray(opportunities) ? opportunities : [];
  const byStage: Record<string, { count: number; amount: number }> = {};
  const top: Array<{
    id: string;
    name: string;
    stage: string;
    amount: number;
    closeDate: string;
    accountName: string;
    owner: string;
    href: string;
  }> = [];
  let amount = 0;
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const stage = String(row.stage || "Lead");
    const dollars = Number(row.amount) || 0;
    amount += dollars;
    if (!byStage[stage]) byStage[stage] = { count: 0, amount: 0 };
    byStage[stage].count += 1;
    byStage[stage].amount += dollars;
    if (top.length < 8) {
      const id = String(row.id || "");
      top.push({
        id: id,
        name: String(row.name || id),
        stage: stage,
        amount: dollars,
        closeDate: String(row.closeDate || "").slice(0, 10),
        accountName: String(row.accountName || ""),
        owner: String(row.owner || ""),
        href: crmOpportunityHref(id),
      });
    }
  }
  const totals = pipeline && pipeline.totals ? pipeline.totals : null;
  return {
    count: totals && Number.isFinite(totals.count as number) ? Number(totals.count) : list.length,
    amount: totals && Number.isFinite(totals.amount as number) ? Number(totals.amount) : amount,
    byStage: byStage,
    top: top,
  };
}

export function compactQuotesForAsk(
  quotes: Array<{
    id?: string;
    quoteNumber?: string;
    name?: string;
    amount?: number | null;
    status?: string;
    validUntil?: string;
    opportunityName?: string;
    opportunityId?: string;
    accountName?: string;
    opportunityHref?: string;
    href?: string;
    soOrderNum?: string;
    soHref?: string | null;
  }>,
  now?: Date
): {
  count: number;
  amount: number;
  expiringSoon: number;
  top: Array<{
    id: string;
    quoteNumber: string;
    name: string;
    amount: number;
    status: string;
    validUntil: string;
    opportunityName: string;
    href: string;
  }>;
} {
  const list = Array.isArray(quotes) ? quotes : [];
  const clock = now || new Date();
  const today = nyToday(clock);
  const horizon = nyToday(new Date(clock.getTime() + 14 * 86400000));
  let amount = 0;
  let expiringSoon = 0;
  const top: Array<{
    id: string;
    quoteNumber: string;
    name: string;
    amount: number;
    status: string;
    validUntil: string;
    opportunityName: string;
    href: string;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const dollars = Number(row.amount) || 0;
    amount += dollars;
    const until = String(row.validUntil || "").slice(0, 10);
    if (until && until >= today && until <= horizon) expiringSoon += 1;
    if (top.length < 8) {
      const id = String(row.id || "");
      const opportunityId = String(row.opportunityId || "");
      top.push({
        id: id,
        quoteNumber: String(row.quoteNumber || ""),
        name: String(row.name || row.quoteNumber || id),
        amount: dollars,
        status: String(row.status || ""),
        validUntil: until,
        opportunityName: String(row.opportunityName || ""),
        href: String(row.href || crmQuoteHref(id || row.quoteNumber) || row.opportunityHref || crmOpportunityHref(opportunityId) || CRM_QUOTES_HREF),
      });
    }
  }
  return { count: list.length, amount: amount, expiringSoon: expiringSoon, top: top };
}

/** Compact Ask payload — not the full 400-row tool load. */
export const ASK_OPEN_DEALS_CAP = 24;
const ASK_TOP_OPEN_CAP = 8;

/** Module-private. Not Symbol.for — other modules cannot mint this. Non-enumerable so `{...dash}` drops it. */
const ASK_CRM_OPEN_OPPS_DASH = Symbol("ask.crm.openOppsDash");

export function markAskCrmOpenOppsDash<T>(payload: T): T {
  if (!payload || typeof payload !== "object") return payload;
  Object.defineProperty(payload, ASK_CRM_OPEN_OPPS_DASH, {
    value: true,
    enumerable: false,
    configurable: true,
    writable: false,
  });
  return payload;
}

export function isAskCrmOpenOppsDash(value: unknown): boolean {
  return !!(value && typeof value === "object" && (value as Record<PropertyKey, unknown>)[ASK_CRM_OPEN_OPPS_DASH] === true);
}

export function compactOpenOppsDashForAsk(dash: {
  asOf?: string;
  month?: string;
  totalOpen?: { count?: number; amount?: number };
  openByStage?: Record<string, { count?: number; amount?: number }>;
  weightedPipeline?: { amount?: number; usedRowProbability?: number; usedStageDefault?: number };
  wonMtd?: { count?: number; amount?: number };
  lostMtd?: { count?: number; amount?: number };
  conversion?: {
    leads?: number;
    quoteReached?: number;
    won?: number;
    quoteOfLeadsPct?: number | null;
    wonOfLeadsPct?: number | null;
  };
  aging?: Array<{ id?: string; label?: string; count?: number; amount?: number }>;
  byOwner?: Array<{ owner?: string; count?: number; amount?: number; weighted?: number }>;
  openOpportunities?: Array<{
    id?: string;
    name?: string;
    stage?: string;
    amount?: number | null;
    closeDate?: string;
    accountName?: string;
    owner?: string;
    nteCustomerId?: string;
    probability?: number | null;
  }>;
}): {
  asOf: string;
  month: string;
  totalOpen: { count: number; amount: number };
  openByStage: Record<string, { count: number; amount: number }>;
  weightedPipeline: number;
  wonMtd: { count: number; amount: number };
  lostMtd: { count: number; amount: number };
  conversion: {
    leads: number;
    quoteReached: number;
    won: number;
    quoteOfLeadsPct: number | null;
    wonOfLeadsPct: number | null;
  };
  aging: Array<{ id: string; label: string; count: number; amount: number }>;
  byOwner: Array<{ owner: string; count: number; amount: number; weighted: number }>;
  topOpen: Array<{
    id: string;
    name: string;
    stage: string;
    amount: number;
    closeDate: string;
    owner: string;
    accountName: string;
    nteCustomerId: string;
    href: string;
  }>;
  deals: Array<{
    id: string;
    name: string;
    stage: string;
    amount: number;
    closeDate: string;
    owner: string;
    accountName: string;
    nteCustomerId: string;
    probability: number | null;
    href: string;
  }>;
} {
  const openByStage: Record<string, { count: number; amount: number }> = {};
  const stages = dash.openByStage || {};
  const stageKeys = Object.keys(stages);
  for (let i = 0; i < stageKeys.length; i++) {
    const key = stageKeys[i];
    const row = stages[key] || {};
    openByStage[key] = { count: Number(row.count) || 0, amount: Number(row.amount) || 0 };
  }
  const aging: Array<{ id: string; label: string; count: number; amount: number }> = [];
  const agingRows = Array.isArray(dash.aging) ? dash.aging : [];
  for (let i = 0; i < agingRows.length; i++) {
    const row = agingRows[i];
    aging.push({
      id: String(row.id || ""),
      label: String(row.label || row.id || ""),
      count: Number(row.count) || 0,
      amount: Number(row.amount) || 0,
    });
  }
  const owners: Array<{ owner: string; count: number; amount: number; weighted: number }> = [];
  const ownerRows = Array.isArray(dash.byOwner) ? dash.byOwner : [];
  for (let i = 0; i < ownerRows.length && owners.length < 8; i++) {
    const row = ownerRows[i];
    owners.push({
      owner: String(row.owner || "Unassigned"),
      count: Number(row.count) || 0,
      amount: Number(row.amount) || 0,
      weighted: Number(row.weighted) || 0,
    });
  }
  const deals: Array<{
    id: string;
    name: string;
    stage: string;
    amount: number;
    closeDate: string;
    owner: string;
    accountName: string;
    nteCustomerId: string;
    probability: number | null;
    href: string;
  }> = [];
  const openRows = Array.isArray(dash.openOpportunities) ? dash.openOpportunities : [];
  for (let i = 0; i < openRows.length; i++) {
    const row = openRows[i];
    const id = String(row.id || "");
    const probability =
      row.probability == null || !Number.isFinite(Number(row.probability)) ? null : Number(row.probability);
    deals.push({
      id: id,
      name: String(row.name || id),
      stage: String(row.stage || ""),
      amount: Number(row.amount) || 0,
      closeDate: String(row.closeDate || "").slice(0, 10),
      owner: String(row.owner || ""),
      accountName: String(row.accountName || ""),
      nteCustomerId: String(row.nteCustomerId || ""),
      probability: probability,
      href: crmOpportunityHref(id),
    });
  }
  const topOpen = deals.slice(0, ASK_TOP_OPEN_CAP).map(function (row) {
    return {
      id: row.id,
      name: row.name,
      stage: row.stage,
      amount: row.amount,
      closeDate: row.closeDate,
      owner: row.owner,
      accountName: row.accountName,
      nteCustomerId: row.nteCustomerId,
      href: row.href,
    };
  });
  const conversion = dash.conversion || {};
  const weightedRaw = dash.weightedPipeline;
  const weightedAmount =
    weightedRaw != null && typeof weightedRaw === "object"
      ? Number((weightedRaw as { amount?: number }).amount) || 0
      : Number(weightedRaw) || 0;
  return {
    asOf: String(dash.asOf || ""),
    month: String(dash.month || ""),
    totalOpen: {
      count: Number(dash.totalOpen && dash.totalOpen.count) || 0,
      amount: Number(dash.totalOpen && dash.totalOpen.amount) || 0,
    },
    openByStage: openByStage,
    weightedPipeline: weightedAmount,
    wonMtd: {
      count: Number(dash.wonMtd && dash.wonMtd.count) || 0,
      amount: Number(dash.wonMtd && dash.wonMtd.amount) || 0,
    },
    lostMtd: {
      count: Number(dash.lostMtd && dash.lostMtd.count) || 0,
      amount: Number(dash.lostMtd && dash.lostMtd.amount) || 0,
    },
    conversion: {
      leads: Number(conversion.leads) || 0,
      quoteReached: Number(conversion.quoteReached) || 0,
      won: Number(conversion.won) || 0,
      quoteOfLeadsPct: conversion.quoteOfLeadsPct == null ? null : Number(conversion.quoteOfLeadsPct),
      wonOfLeadsPct: conversion.wonOfLeadsPct == null ? null : Number(conversion.wonOfLeadsPct),
    },
    aging: aging,
    byOwner: owners,
    topOpen: topOpen,
    deals: deals.slice(0, ASK_OPEN_DEALS_CAP),
  };
}

export function compactAuditForAsk(
  events: Array<{
    eventType?: string;
    summary?: string;
    actorLabel?: string;
    actorId?: string;
    createdAt?: string;
    entityHref?: string;
    entityType?: string;
  }>,
  total?: number
): {
  total: number;
  recent: Array<{
    eventType: string;
    summary: string;
    actor: string;
    createdAt: string;
    href: string;
  }>;
} {
  const list = Array.isArray(events) ? events : [];
  const recent: Array<{
    eventType: string;
    summary: string;
    actor: string;
    createdAt: string;
    href: string;
  }> = [];
  for (let i = 0; i < list.length && recent.length < 8; i++) {
    const row = list[i];
    recent.push({
      eventType: String(row.eventType || ""),
      summary: String(row.summary || ""),
      actor: String(row.actorLabel || row.actorId || "Unknown"),
      createdAt: String(row.createdAt || "").slice(0, 10),
      href: String(row.entityHref || CRM_AUDIT_HREF),
    });
  }
  return {
    total: Number.isFinite(total as number) ? Number(total) : list.length,
    recent: recent,
  };
}

export const CRM_ASK_TOOL_NAMES = [
  "get_crm_accounts",
  "get_crm_contacts",
  "get_crm_prospects",
  "get_crm_opportunities",
  "get_crm_quotes",
  "get_crm_open_opps_dash",
  "get_crm_coaching",
  "get_crm_audit",
  "get_crm_predictions",
  "get_crm_account_prep",
  "get_crm_meeting_prep",
  "get_crm_territories",
  "get_crm_account_assignment",
  "get_crm_assignment_history",
] as const;
