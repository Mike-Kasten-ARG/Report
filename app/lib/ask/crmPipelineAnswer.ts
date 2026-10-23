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
import { ASK_OPEN_DEALS_CAP, compactOpenOppsDashForAsk, isAskCrmOpenOppsDash } from "../crm/askMike";
import type { CrmOpportunity } from "../crm/opportunityModel";
import { formatCrmMoney, parseOpportunityStage } from "../crm/opportunityModel";
import { CRM_OPPORTUNITIES_DASH_HREF, crmOpportunityHref } from "../crm/opportunityRoutes";
import { buildOpenOpportunitiesDash, weightedAmount } from "../crm/opportunitiesDash";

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

/** Pipeline / open-opps questions, including short follow-ups about the same book. */
export function isAskCrmPipelineQuestion(question: string) {
  const q = String(question || "")
    .trim()
    .toLowerCase();
  if (!q) return false;
  if (
    /\b(open po|open orders?|purchasing|inventory|backorder|scorecard|gp%|commissions?|fill rate)\b/.test(
      q
    )
  ) {
    return false;
  }
  if (/open opportunit|open-?opps?/.test(q)) return true;
  if (/\bopen pipeline\b|\bweighted pipeline\b|\bmy pipeline\b|\bthe pipeline\b|\bopen deals?\b/.test(q)) {
    return true;
  }
  if (/\bpipeline\b/.test(q) && /\b(open|weighted|deals?|opportunit|forecast|dash)\b/.test(q)) return true;
  if (/open \$|open dollars/.test(q) && /\b(pipeline|opportunit|weighted|deals?)\b/.test(q)) return true;
  if (/^(which|what|show|list)\b/.test(q) && /\b(deals?|opps?|opportunit|pipeline|weighted)\b/.test(q)) {
    return true;
  }
  if (
    /\bbreak(?:\s*(?:it|that|this)?\s*down)\b/.test(q) &&
    /\b(deals?|opps?|opportunit|pipeline|weighted)\b/.test(q)
  ) {
    return true;
  }
  if (/\b(those deals|those opps|the weighted pipeline)\b/.test(q)) return true;
  return false;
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
