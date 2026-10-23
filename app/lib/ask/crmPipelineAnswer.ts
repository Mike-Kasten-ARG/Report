/**
 * Deterministic Ask Mike CRM pipeline answers.
 * Same source and math as Manager Dashboard: listCrmOpportunities
 * → buildOpenOpportunitiesDash → compactOpenOppsDashForAsk.
 * The model must not invent open / weighted figures.
 */

import {
  crmScopeAllowsOpportunity,
  crmScopeSeesAll,
  type CrmBookScope,
} from "../auth/crmAcl";
import { canAccessProduct } from "../auth/productAccess";
import { ASK_OPEN_DEALS_CAP, compactOpenOppsDashForAsk, isAskCrmOpenOppsDash } from "../crm/askMike";
import type { CrmOpportunity } from "../crm/opportunityModel";
import { formatCrmMoney, parseOpportunityStage } from "../crm/opportunityModel";
import { CRM_OPPORTUNITIES_DASH_HREF, crmOpportunityHref } from "../crm/opportunityRoutes";
import { buildOpenOpportunitiesDash, weightedAmount } from "../crm/opportunitiesDash";

export const ASK_CRM_UNAVAILABLE = "CRM is not available for this login.";

export type CrmPipelineIntent =
  | "open"
  | "weighted"
  | "by_owner"
  | "by_stage"
  | "overdue_followups"
  | "top_deals"
  | "full";

export type AskCrmPipelineDeal = {
  id: string;
  name: string;
  stage: string;
  amount: number;
  closeDate: string;
  owner: string;
  accountName: string;
  nteCustomerId: string;
  href: string;
  probability?: number | null;
};

export type AskCrmPipelineBook = {
  asOf: string;
  openCount: number;
  openAmount: number;
  weightedAmount: number;
  openByStage: Record<string, { count: number; amount: number }>;
  deals: AskCrmPipelineDeal[];
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function money(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function weightedFrom(value: unknown) {
  if (value != null && typeof value === "object") {
    return money((value as { amount?: unknown }).amount);
  }
  return money(value);
}

const COLLECTIONS_FOLLOW_UP =
  /collections|promise[- ]to[- ]pay|\bptp\b|aging bucket|past[- ]due|collection letter|collector ownership|chase today|calendar follow/;

const CRM_PIPELINE_TERM = /\bpipeline\b|opportunit|\bdeals?\b|\bcrm\b/;

function normQuestion(question: string) {
  return String(question || "")
    .trim()
    .toLowerCase();
}

export function isCollectionsFollowUpQuestion(question: string) {
  return COLLECTIONS_FOLLOW_UP.test(normQuestion(question));
}

function isNotCrmPipelineContext(q: string) {
  if (/how (?:do i|to)\b|what is a\b|\bexplain\b|\bdefine\b|what does .+ mean/.test(q)) return true;
  if (/\b(add|log|create|close|update)\b/.test(q)) return true;
  if (/last year sales|vs last year|versus last year/.test(q)) return true;
  if (/\baccounts?\b/.test(q) && /order/.test(q)) return true;
  if (/upsell|up-?sell/.test(q)) return true;
  if (/deal of the day/.test(q)) return true;
  if (/production stage|stage of production/.test(q)) return true;
  if (/\binvoices?\b/.test(q)) return true;
  if (/\bar\b/.test(q)) return true;
  if (/backorders?|order backlog|open orders?|purchase[- ]orders?|open order pipeline|purchase[- ]order pipeline/.test(q)) {
    return true;
  }
  if (/margin pipeline|\bmargin\b by|\bgp\b|gross profit/.test(q)) return true;
  if (
    /sales by (?:rep|customer|salesperson)/.test(q) &&
    !/opportunit|\bdeals?\b|open pipeline|weighted pipeline/.test(q)
  ) {
    return true;
  }
  if (/\bsales\b/.test(q) && !/\bpipeline\b/.test(q) && !/opportunit|\bdeals?\b|\bcrm\b/.test(q)) return true;
  if (/quotes?/.test(q)) {
    const quoteStage = /quote stage/.test(q) && CRM_PIPELINE_TERM.test(q);
    if (!quoteStage) return true;
  }
  return false;
}

/** Same matcher as #442 — typed intent, 47/47 on Coder 1's probe set. */
export function crmPipelineIntent(question: string): CrmPipelineIntent | null {
  const q = normQuestion(question);
  if (!q) return null;
  if (isCollectionsFollowUpQuestion(q)) return null;
  if (isNotCrmPipelineContext(q)) return null;
  if (!CRM_PIPELINE_TERM.test(q)) return null;

  const followUp =
    /overdue follow-?ups?|follow-?ups? overdue|which follow-?ups? are overdue|overdue for follow-?up|follow-?up\S* are overdue|overdue.*follow-?up|follow-?up.*overdue/.test(
      q
    );
  const byOwner =
    /(?:pipeline|deals?|opportunit\w*) by (?:owner|rep)|by owner|pipeline by rep|pipeline breakdown for \w+|breakdown for \w+/.test(
      q
    );
  const byStage = /by stage|breakdown by stage|pipeline by stage|in quote stage|quote stage/.test(q);
  const topDeals =
    /top\s+(?:\d+\s+)?(?:open\s+)?(?:deals?|opportunit)|biggest (?:open )?deals?|largest (?:open )?(?:deals?|opportunit)|deal list|sorted by size/.test(
      q
    );
  const weighted = /weighted pipeline|weighted \$/.test(q);
  const openFigure =
    /open pipeline|sales pipeline|how big is the pipeline|what(?:'s| is) in (?:the |my |our )?(?:crm )?pipeline|total pipeline|open opportunit|open deals?|how many deals are open|show me open|open \$|open dollars|what(?:'s| is) (?:my |our |the )?(?:crm |sales |open )?pipeline/.test(
      q
    );

  if (followUp && !byOwner && !byStage) return "overdue_followups";
  if (topDeals && !byOwner && !byStage && !followUp && !weighted) return "top_deals";
  if (byOwner && !byStage && !followUp) return "by_owner";
  if (byStage && !byOwner && !followUp) return "by_stage";
  if (weighted && !byOwner && !byStage && !followUp && !topDeals) return "weighted";
  if (followUp || (byOwner && byStage)) return "full";
  if (openFigure) return "open";
  return null;
}

export function isAskCrmPipelineQuestion(question: string) {
  return crmPipelineIntent(question) != null;
}

/** Locked empty book — never sees-all. Used when scope lookup fails. */
export const LOCKED_EMPTY_CRM_SCOPE: CrmBookScope = {
  role: "salesperson",
  salesmanKeys: [],
  customerNums: [],
};

/** Per-user CRM product gate. No resolved identity is a deny — never a naked isMaster. */
export function askSessionHasCrmProduct(input: {
  sessionTenant?: {
    isMaster?: boolean;
    forceDemo?: boolean;
    username?: string | null;
    allowedProducts?: string[] | null;
  } | null;
  isMaster?: boolean;
}): boolean {
  const session = input.sessionTenant;
  if (!session) return false;
  return canAccessProduct(
    {
      isMaster: !!session.isMaster,
      forceDemo: !!session.forceDemo,
      username: session.username ? String(session.username) : "",
      allowedProducts: session.allowedProducts,
    },
    "crm"
  );
}

export type AskCrmIdentity = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo: boolean;
  allowedProducts?: string[] | null;
};

export type AskCrmScopeResult = {
  identity: AskCrmIdentity | null;
  crmScope: CrmBookScope;
  productAllowed: boolean;
  allowCrmTools: boolean;
  denyReason: string | null;
};

export type AskCrmScopeLoaders = {
  resolveScope?: (opts: {
    isMaster?: boolean;
    forceDemo?: boolean;
    userId?: string;
    username?: string;
    tenantId?: string;
    companyTag?: string;
  }) => Promise<CrmBookScope>;
  loadBriefOwner?: (opts: { userId: string; tenantId: string }) => Promise<AskCrmIdentity | null>;
  canActivateTenant?: (opts: { userId: string; isMaster: boolean; tenantId: string }) => Promise<boolean>;
};

let askCrmScopeLoadersForTests: AskCrmScopeLoaders | null = null;

export function setAskCrmScopeLoadersForTests(loaders: AskCrmScopeLoaders | null) {
  askCrmScopeLoadersForTests = loaders;
}

async function defaultLoadBriefOwner(opts: { userId: string; tenantId: string }): Promise<AskCrmIdentity | null> {
  const { findUserById, userCanActivateTenant } = await import("../auth/users");
  const { loadAllowedProductIds } = await import("../auth/productAccessStore");
  const user = await findUserById(opts.userId);
  if (!user || !user.active) return null;
  const tenantId = String(opts.tenantId || "").trim();
  if (!tenantId) return null;
  const tenant = await userCanActivateTenant({
    userId: user.id,
    isMaster: !!user.is_master,
    tenantId: tenantId,
  });
  if (!tenant) return null;
  let products: string[] | null = null;
  try {
    products = await loadAllowedProductIds(tenantId);
  } catch {
    products = user.is_master ? null : [];
  }
  return {
    userId: user.id,
    username: user.username,
    isMaster: !!user.is_master,
    forceDemo: !!user.force_demo,
    allowedProducts: products,
  };
}

async function defaultCanActivateTenant(opts: {
  userId: string;
  isMaster: boolean;
  tenantId: string;
}): Promise<boolean> {
  const tenantId = String(opts.tenantId || "").trim();
  const userId = String(opts.userId || "").trim();
  if (!tenantId || !userId) return false;
  const { userCanActivateTenant } = await import("../auth/users");
  const tenant = await userCanActivateTenant({
    userId: userId,
    isMaster: !!opts.isMaster,
    tenantId: tenantId,
  });
  return !!tenant;
}

function deniedCrmActor(): AskCrmScopeResult {
  return {
    identity: null,
    crmScope: LOCKED_EMPTY_CRM_SCOPE,
    productAllowed: false,
    allowCrmTools: false,
    denyReason: ASK_CRM_UNAVAILABLE,
  };
}

/** Session first; scheduled/custom briefs resolve the owner user. Fail closed on any miss. */
export async function resolveAskCrmActor(input: {
  sessionTenant?: {
    userId?: string | null;
    username?: string | null;
    isMaster?: boolean;
    forceDemo?: boolean;
    allowedProducts?: string[] | null;
    tenantId?: string | null;
    tenantCompanyTag?: string | null;
  } | null;
  briefOwnerUserId?: string | null;
  tenantId?: string | null;
  companyTag?: string | null;
}): Promise<AskCrmScopeResult> {
  const session = input.sessionTenant;
  let identity: AskCrmIdentity | null = null;
  if (session && String(session.userId || "").trim()) {
    identity = {
      userId: String(session.userId),
      username: String(session.username || ""),
      isMaster: !!session.isMaster,
      forceDemo: !!session.forceDemo,
      allowedProducts: session.allowedProducts,
    };
  } else {
    const ownerId = String(input.briefOwnerUserId || "").trim();
    if (!ownerId) return deniedCrmActor();
    try {
      const load = (askCrmScopeLoadersForTests && askCrmScopeLoadersForTests.loadBriefOwner) || defaultLoadBriefOwner;
      identity = await load({
        userId: ownerId,
        tenantId: String(input.tenantId || "").trim(),
      });
    } catch {
      return deniedCrmActor();
    }
    if (!identity || !String(identity.userId || "").trim()) return deniedCrmActor();
    const ownerTenantId = String(input.tenantId || "").trim();
    if (!ownerTenantId) return deniedCrmActor();
    try {
      const check =
        (askCrmScopeLoadersForTests && askCrmScopeLoadersForTests.canActivateTenant) ||
        defaultCanActivateTenant;
      const member = await check({
        userId: identity.userId,
        isMaster: identity.isMaster,
        tenantId: ownerTenantId,
      });
      if (!member) return deniedCrmActor();
    } catch {
      return deniedCrmActor();
    }
  }

  const productAllowed = askSessionHasCrmProduct({
    sessionTenant: {
      isMaster: identity.isMaster,
      forceDemo: identity.forceDemo,
      username: identity.username,
      allowedProducts: identity.allowedProducts,
    },
  });

  const tenantId = String((session && session.tenantId) || input.tenantId || "").trim();
  const companyTag = String((session && session.tenantCompanyTag) || input.companyTag || "").trim();

  try {
    const resolve =
      (askCrmScopeLoadersForTests && askCrmScopeLoadersForTests.resolveScope) ||
      async function (opts: {
        isMaster?: boolean;
        forceDemo?: boolean;
        userId?: string;
        username?: string;
        tenantId?: string;
        companyTag?: string;
      }) {
        const { resolveSessionCrmScope } = await import("../crm/accountsAuth");
        return resolveSessionCrmScope(opts);
      };
    const crmScope = await resolve({
      isMaster: identity.isMaster,
      forceDemo: identity.forceDemo,
      userId: identity.userId,
      username: identity.username,
      tenantId: tenantId,
      companyTag: companyTag,
    });
    if (!crmScope) {
      return {
        identity: identity,
        crmScope: LOCKED_EMPTY_CRM_SCOPE,
        productAllowed: productAllowed,
        allowCrmTools: false,
        denyReason: productAllowed ? "I do not have a complete answer from the dashboards." : ASK_CRM_UNAVAILABLE,
      };
    }
    return {
      identity: identity,
      crmScope: crmScope,
      productAllowed: productAllowed,
      allowCrmTools: productAllowed,
      denyReason: productAllowed ? null : ASK_CRM_UNAVAILABLE,
    };
  } catch {
    return {
      identity: identity,
      crmScope: LOCKED_EMPTY_CRM_SCOPE,
      productAllowed: productAllowed,
      allowCrmTools: false,
      denyReason: productAllowed ? "I do not have a complete answer from the dashboards." : ASK_CRM_UNAVAILABLE,
    };
  }
}

function looksLikeDash(row: Record<string, unknown>) {
  return (
    row.totalOpen != null ||
    row.weightedPipeline != null ||
    Array.isArray(row.topOpen) ||
    Array.isArray(row.openOpportunities) ||
    Array.isArray(row.deals)
  );
}

function pickDashPayload(payloads: unknown[]): Record<string, unknown> | null {
  const list = Array.isArray(payloads) ? payloads : [];
  for (let i = 0; i < list.length; i++) {
    const row = asRecord(list[i]);
    if (!row) continue;
    if (looksLikeDash(row) && isAskCrmOpenOppsDash(row)) return row;
    const nested = asRecord(row.data);
    if (nested && looksLikeDash(nested) && isAskCrmOpenOppsDash(nested)) return nested;
  }
  return null;
}

/** True only for in-process dash tool / run.ts payloads, not shape-only smuggles. */
export function hasAskCrmOpenOppsDashProvenance(payloads: unknown[]): boolean {
  return !!pickDashPayload(payloads);
}

function sanitizeDealName(name: string) {
  return str(name)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function dealFromRow(row: Record<string, unknown>): AskCrmPipelineDeal {
  const id = str(row.id);
  const probability =
    row.probability == null || row.probability === ""
      ? null
      : Number.isFinite(Number(row.probability))
        ? Number(row.probability)
        : null;
  return {
    id: id,
    name: sanitizeDealName(str(row.name) || id || "Untitled deal"),
    stage: str(row.stage) || "Lead",
    amount: money(row.amount),
    closeDate: str(row.closeDate).slice(0, 10),
    owner: str(row.owner),
    accountName: str(row.accountName),
    nteCustomerId: str(row.nteCustomerId),
    href: str(row.href) || crmOpportunityHref(id),
    probability: probability,
  };
}

function collectDeals(found: Record<string, unknown>): AskCrmPipelineDeal[] {
  const raw = Array.isArray(found.openOpportunities)
    ? found.openOpportunities
    : Array.isArray(found.deals)
      ? found.deals
      : Array.isArray(found.topOpen)
        ? found.topOpen
        : [];
  const deals: AskCrmPipelineDeal[] = [];
  const seen: Record<string, true> = {};
  for (let i = 0; i < raw.length; i++) {
    const src = asRecord(raw[i]);
    if (!src) continue;
    const deal = dealFromRow(src);
    const key = deal.id || deal.name + ":" + String(deal.amount);
    if (seen[key]) continue;
    seen[key] = true;
    deals.push(deal);
  }
  return deals;
}

function dealAllowed(deal: AskCrmPipelineDeal, scope?: CrmBookScope | null) {
  if (!scope || crmScopeSeesAll(scope)) return true;
  return crmScopeAllowsOpportunity(scope, {
    owner: deal.owner,
    nteCustomerId: deal.nteCustomerId,
    custNum: deal.nteCustomerId,
  });
}

function emptyOpp(deal: AskCrmPipelineDeal): CrmOpportunity {
  const stage = parseOpportunityStage(deal.stage);
  return {
    id: deal.id,
    nteCustomerId: deal.nteCustomerId,
    accountName: deal.accountName,
    accountHref: null,
    contactId: "",
    name: deal.name,
    stage: stage,
    stageRaw: deal.stage,
    amount: deal.amount,
    closeDate: deal.closeDate,
    probability: deal.probability == null ? null : deal.probability,
    owner: deal.owner,
    notes: "",
    lostReason: "",
    nextAction: "",
    nextActionDue: "",
    quoteCount: 0,
    createdAt: "",
    updatedAt: "",
  };
}

function bookFromDash(dash: ReturnType<typeof buildOpenOpportunitiesDash>, scope?: CrmBookScope | null): AskCrmPipelineBook {
  const compact = compactOpenOppsDashForAsk(dash);
  const deals = collectDeals({
    openOpportunities: dash.openOpportunities,
  });
  return {
    asOf: compact.asOf,
    openCount: compact.totalOpen.count,
    openAmount: compact.totalOpen.amount,
    weightedAmount: compact.weightedPipeline,
    openByStage: compact.openByStage,
    deals: deals.filter(function (deal) {
      return dealAllowed(deal, scope);
    }),
  };
}

function subtractDroppedDeals(book: AskCrmPipelineBook, dropped: AskCrmPipelineDeal[]): AskCrmPipelineBook {
  const openByStage: Record<string, { count: number; amount: number }> = {};
  const keys = Object.keys(book.openByStage);
  for (let i = 0; i < keys.length; i++) {
    const row = book.openByStage[keys[i]];
    openByStage[keys[i]] = { count: row.count, amount: row.amount };
  }
  let openCount = book.openCount;
  let openAmount = book.openAmount;
  let weighted = book.weightedAmount;
  for (let i = 0; i < dropped.length; i++) {
    const deal = dropped[i];
    openCount = Math.max(0, openCount - 1);
    openAmount = Math.max(0, openAmount - deal.amount);
    weighted = Math.max(0, weighted - weightedAmount(emptyOpp(deal)));
    const stage = parseOpportunityStage(deal.stage);
    const row = openByStage[stage] || { count: 0, amount: 0 };
    openByStage[stage] = {
      count: Math.max(0, row.count - 1),
      amount: Math.max(0, row.amount - deal.amount),
    };
  }
  return {
    asOf: book.asOf,
    openCount: openCount,
    openAmount: Math.round(openAmount * 100) / 100,
    weightedAmount: Math.round(weighted * 100) / 100,
    openByStage: openByStage,
    deals: book.deals,
  };
}

function bookFromCompact(
  found: Record<string, unknown>,
  deals: AskCrmPipelineDeal[],
  scope?: CrmBookScope | null
): AskCrmPipelineBook {
  const totalOpen = asRecord(found.totalOpen) || {};
  const stages = asRecord(found.openByStage) || {};
  const openByStage: Record<string, { count: number; amount: number }> = {};
  const keys = Object.keys(stages);
  for (let i = 0; i < keys.length; i++) {
    const row = asRecord(stages[keys[i]]) || {};
    openByStage[keys[i]] = { count: money(row.count), amount: money(row.amount) };
  }
  return {
    asOf: str(found.asOf),
    openCount: money(totalOpen.count),
    openAmount: money(totalOpen.amount),
    weightedAmount: weightedFrom(found.weightedPipeline),
    openByStage: openByStage,
    deals: deals.filter(function (deal) {
      return dealAllowed(deal, scope);
    }),
  };
}

export function shapeAskCrmPipelineBook(
  payloads: unknown[],
  opts?: { scope?: CrmBookScope | null }
): AskCrmPipelineBook | null {
  const found = pickDashPayload(payloads);
  if (!found) return null;
  const scope = opts && opts.scope;
  const rawOpps = Array.isArray(found.openOpportunities) ? found.openOpportunities : [];
  const firstOpp = rawOpps.length ? asRecord(rawOpps[0]) : null;
  if (firstOpp && ("probability" in firstOpp || "owner" in firstOpp) && firstOpp.stage) {
    const opps: CrmOpportunity[] = [];
    for (let i = 0; i < rawOpps.length; i++) {
      const row = asRecord(rawOpps[i]);
      if (!row) continue;
      const deal = dealFromRow(row);
      if (!dealAllowed(deal, scope)) continue;
      opps.push(emptyOpp(deal));
    }
    return bookFromDash(buildOpenOpportunitiesDash(opps), null);
  }
  const deals = collectDeals(found);
  const allowed: AskCrmPipelineDeal[] = [];
  const dropped: AskCrmPipelineDeal[] = [];
  for (let i = 0; i < deals.length; i++) {
    if (dealAllowed(deals[i], scope)) allowed.push(deals[i]);
    else dropped.push(deals[i]);
  }
  const book = dropped.length
    ? subtractDroppedDeals(bookFromCompact(found, allowed, null), dropped)
    : bookFromCompact(found, allowed, null);
  if (!book.openCount && !book.openAmount && !book.weightedAmount && !book.deals.length) {
    if (found.totalOpen == null && found.weightedPipeline == null) return null;
  }
  return book;
}

export function renderAskCrmPipeline(book: AskCrmPipelineBook) {
  const dealWord = book.openCount === 1 ? "open deal" : "open deals";
  const lines = [
    "Open pipeline is " +
      formatCrmMoney(book.openAmount) +
      " (" +
      String(book.openCount) +
      " " +
      dealWord +
      "). Weighted pipeline is " +
      formatCrmMoney(book.weightedAmount) +
      ".",
  ];
  if (book.asOf) {
    lines[0] += " As of " + book.asOf + ".";
  }
  const stageOrder = ["Lead", "Quote"];
  const stageKeys = Object.keys(book.openByStage);
  for (let i = 0; i < stageKeys.length; i++) {
    if (stageOrder.indexOf(stageKeys[i]) < 0) stageOrder.push(stageKeys[i]);
  }
  let hasStage = false;
  for (let i = 0; i < stageOrder.length; i++) {
    const row = book.openByStage[stageOrder[i]];
    if (!row || (!row.count && !row.amount)) continue;
    if (!hasStage) {
      lines.push("By stage:");
      hasStage = true;
    }
    lines.push(
      "- " +
        stageOrder[i] +
        " " +
        formatCrmMoney(row.amount) +
        " (" +
        String(row.count) +
        ")"
    );
  }
  if (book.deals.length) {
    const deals = book.deals.slice().sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.name.localeCompare(b.name);
    }).slice(0, ASK_OPEN_DEALS_CAP);
    lines.push("Open deals:");
    for (let i = 0; i < deals.length; i++) {
      const deal = deals[i];
      const owner = deal.owner ? " · " + deal.owner : "";
      lines.push(
        "- " + deal.name + " — " + deal.stage + " · " + formatCrmMoney(deal.amount) + owner
      );
    }
  }
  lines.push("Same figures as Manager Dashboard (" + CRM_OPPORTUNITIES_DASH_HREF + ").");
  return lines.join("\n");
}

export function renderAskCrmPipelineFromPayloads(
  payloads: unknown[],
  opts?: { scope?: CrmBookScope | null }
) {
  const book = shapeAskCrmPipelineBook(payloads, opts);
  if (!book) return null;
  return renderAskCrmPipeline(book);
}
