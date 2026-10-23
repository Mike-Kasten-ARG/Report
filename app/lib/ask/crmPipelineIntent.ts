/**
 * Client-safe CRM pipeline question matcher. Keep this file free of
 * server-only imports so Ask Mike can use it from the drawer.
 */

export type CrmPipelineIntent =
  | "open"
  | "weighted"
  | "by_owner"
  | "by_stage"
  | "overdue_followups"
  | "top_deals"
  | "full";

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
