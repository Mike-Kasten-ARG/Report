/**
 * Deterministic Ask Mike answers for CRM pipeline questions.
 * Figures come from the same Manager Dashboard rollup as
 * GET /api/crm/opportunities/dash. No new SQL.
 */

import { formatCrmMoney } from "../crm/opportunityModel";
import type { OpenOpportunitiesDash } from "../crm/opportunitiesDash";
import type { CrmTodayItem } from "../crm/activitiesMvpModel";
import {
  CRM_OPPORTUNITIES_DASH_HREF,
  CRM_OPPORTUNITIES_HREF,
  crmOpportunityHref,
} from "../crm/opportunityRoutes";
import { CRM_TODAY_HREF } from "../crm/nav";

export type AskCrmExclusion = {
  name?: string;
  tag?: string;
  productLabel?: string;
  note?: string;
};

export type CrmPipelineIntent =
  | "open"
  | "weighted"
  | "by_owner"
  | "by_stage"
  | "overdue_followups"
  | "top_deals"
  | "full";

export type AskCrmLink = { label: string; href: string; metric?: string };

export type AskCrmPipelineBook = {
  dash: OpenOpportunitiesDash;
  followUps: CrmTodayItem[];
  exclusions: AskCrmExclusion[];
};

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

function money(value: number | null | undefined) {
  return formatCrmMoney(value);
}

function agingBucket(dash: OpenOpportunitiesDash, id: string) {
  const rows = Array.isArray(dash.aging) ? dash.aging : [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].id === id) return rows[i];
  }
  return { id: id, label: id, count: 0, amount: 0 };
}

function topOpenDeals(dash: OpenOpportunitiesDash, limit = 5) {
  const rows = Array.isArray(dash.openOpportunities) ? dash.openOpportunities.slice() : [];
  rows.sort(function (a, b) {
    const aa = Number(a.amount) || 0;
    const bb = Number(b.amount) || 0;
    if (bb !== aa) return bb - aa;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
  return rows.slice(0, limit);
}

function overdueFollowUps(items: CrmTodayItem[]) {
  const list = Array.isArray(items) ? items : [];
  const overdue: CrmTodayItem[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].due === "overdue") overdue.push(list[i]);
  }
  return overdue;
}

export function renderAskCrmPipeline(
  question: string,
  book: AskCrmPipelineBook | null | undefined
): string {
  if (!book || !book.dash) {
    return "CRM pipeline is not available for this login.";
  }
  const intent = crmPipelineIntent(question) || "open";
  const dash = book.dash;
  const parts: string[] = [];
  const openLine =
    "Open pipeline is " +
    money(dash.totalOpen.amount) +
    " across " +
    String(dash.totalOpen.count) +
    " open opportunit" +
    (dash.totalOpen.count === 1 ? "y" : "ies") +
    ".";
  const weightedLine = "Weighted pipeline is " + money(dash.weightedPipeline.amount) + ".";

  if (intent !== "overdue_followups") {
    parts.push(openLine);
    parts.push(weightedLine);
  }

  if (intent === "by_stage" || intent === "full") {
    const stages = dash.openByStage;
    const stageBits: string[] = [];
    const keys = (Object.keys(stages) as Array<keyof typeof stages>);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const row = stages[key];
      if (!row || (!row.count && !row.amount)) continue;
      stageBits.push(String(key) + " " + money(row.amount) + " (" + String(row.count) + ")");
    }
    if (stageBits.length) parts.push("By stage: " + stageBits.join(", ") + ".");
  }

  if (intent === "by_owner" || intent === "full") {
    const owners = Array.isArray(dash.byOwner) ? dash.byOwner : [];
    const ownerBits: string[] = [];
    for (let i = 0; i < owners.length && ownerBits.length < 8; i++) {
      const row = owners[i];
      ownerBits.push(
        String(row.owner || "Unassigned") +
          " " +
          money(row.amount) +
          " weighted " +
          money(row.weighted) +
          " (" +
          String(row.count) +
          ")"
      );
    }
    if (ownerBits.length) parts.push("By owner: " + ownerBits.join("; ") + ".");
  }

  if (intent === "overdue_followups" || intent === "full") {
    const overdueDeals = agingBucket(dash, "overdue");
    const followUps = overdueFollowUps(book.followUps);
    parts.push(
      "Overdue pipeline deals are " +
        money(overdueDeals.amount) +
        " across " +
        String(overdueDeals.count) +
        "."
    );
    if (followUps.length) {
      const names: string[] = [];
      for (let i = 0; i < followUps.length && names.length < 5; i++) {
        const row = followUps[i];
        names.push(String(row.title || row.opportunityName || row.accountName || row.body || row.id));
      }
      parts.push(
        "Overdue follow-ups: " + String(followUps.length) + (names.length ? " — " + names.join("; ") : "") + "."
      );
    } else {
      parts.push("Overdue follow-ups: 0.");
    }
  }

  if (intent !== "weighted" && intent !== "by_stage" && intent !== "by_owner") {
    const deals = topOpenDeals(dash);
    if (deals.length) {
      const bits: string[] = [];
      for (let i = 0; i < deals.length; i++) {
        const row = deals[i];
        bits.push(
          String(row.name || row.id) +
            " " +
            money(row.amount) +
            " " +
            String(row.stage || "") +
            (row.owner ? " (" + row.owner + ")" : "")
        );
      }
      parts.push("Top deals: " + bits.join("; ") + ".");
    }
  }

  if (!parts.length) {
    parts.push(openLine);
    parts.push(weightedLine);
  }
  return finishAnswer(parts, book.exclusions);
}

function exclusionNote(row: AskCrmExclusion) {
  if (row.note) return row.note;
  const name = String(row.name || row.tag || "Tenant").trim() || "Tenant";
  const label = String(row.productLabel || "product").trim() || "product";
  return name + " excluded: no " + label + " access";
}

function finishAnswer(parts: string[], exclusions: AskCrmExclusion[] | undefined) {
  const notes = Array.isArray(exclusions) ? exclusions : [];
  for (let i = 0; i < notes.length; i++) {
    const note = exclusionNote(notes[i]);
    if (note) parts.push(note + ".");
  }
  return parts.join(" ");
}

export function renderAskCrmPipelineFromPayloads(question: string, payloads: unknown[]) {
  const book = askCrmPipelineBookFromPayloads(payloads);
  return renderAskCrmPipeline(question, book);
}

export function askCrmPipelineBookFromPayloads(payloads: unknown[]): AskCrmPipelineBook | null {
  const list = Array.isArray(payloads) ? payloads : [];
  let dash: OpenOpportunitiesDash | null = null;
  let followUps: CrmTodayItem[] = [];
  let exclusions: AskCrmExclusion[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || typeof row !== "object") continue;
    const data = row as Record<string, unknown>;
    if (data.dash && typeof data.dash === "object" && (data.dash as OpenOpportunitiesDash).totalOpen) {
      dash = data.dash as OpenOpportunitiesDash;
    } else if (data.totalOpen && data.weightedPipeline) {
      dash = data as unknown as OpenOpportunitiesDash;
    }
    if (Array.isArray(data.followUps)) followUps = data.followUps as CrmTodayItem[];
    if (Array.isArray(data.excludedTenants)) {
      exclusions = data.excludedTenants as AskCrmExclusion[];
    }
  }
  if (!dash) return null;
  return { dash: dash, followUps: followUps, exclusions: exclusions };
}

export function askCrmPipelineSources(includeFollowUps?: boolean): AskCrmLink[] {
  const sources: AskCrmLink[] = [
    { label: "Manager Dashboard", href: CRM_OPPORTUNITIES_DASH_HREF, metric: "open $ / weighted / aging" },
  ];
  if (includeFollowUps) {
    sources.push({ label: "Today", href: CRM_TODAY_HREF, metric: "overdue follow-ups" });
  }
  return sources;
}

export function askCrmPipelineNextSteps(): AskCrmLink[] {
  return [
    { label: "Open Manager Dashboard", href: CRM_OPPORTUNITIES_DASH_HREF },
    { label: "Open pipeline", href: CRM_OPPORTUNITIES_HREF },
  ];
}

export function askCrmPipelineTools(question: string): string[] {
  const intent = crmPipelineIntent(question);
  const tools = ["get_crm_open_opps_dash"];
  if (intent === "overdue_followups" || intent === "full") tools.push("get_crm_coaching");
  return tools;
}

export function topDealHref(id: string) {
  return crmOpportunityHref(id);
}
