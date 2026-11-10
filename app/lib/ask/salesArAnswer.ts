/**
 * Compatibility wrappers for the YTD sales + open AR overdue pair.
 * Composition lives in the general Ask metric catalog (`metrics.ts`).
 */

import {
  ASK_AR_OPEN_SOURCE_LABEL,
  ASK_AR_OVERDUE_SOURCE_METRIC,
  ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
  ASK_YTD_SALES_SOURCE_LABEL,
  ASK_YTD_SALES_SOURCE_METRIC,
  pickAskRequestedMetricSources,
  pickAskRequestedMetricSteps,
  renderAskRequestedMetrics,
  requestedAskMetricIds,
  type AskCitedLink,
} from "./metrics";

export {
  ASK_AR_OPEN_SOURCE_LABEL,
  ASK_AR_OVERDUE_SOURCE_METRIC,
  ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION,
  ASK_YTD_SALES_SOURCE_LABEL,
  ASK_YTD_SALES_SOURCE_METRIC,
};

export type { AskCitedLink };

export function isAskYtdSalesAndArOverdueQuestion(question: string) {
  const ids = requestedAskMetricIds(question);
  return ids.indexOf("sales_book") >= 0 && ids.indexOf("ar_overdue") >= 0;
}

export function renderAskYtdSalesAndArOverdue(salesData: unknown, payloads: unknown[]) {
  return renderAskRequestedMetrics(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION, salesData, payloads);
}

export function pickAskYtdSalesAndArOverdueSources<T extends AskCitedLink>(sources?: T[] | null): T[] {
  return pickAskRequestedMetricSources(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION, sources);
}

export function pickAskYtdSalesAndArOverdueSteps<T extends AskCitedLink>(steps?: T[] | null): T[] {
  return pickAskRequestedMetricSteps(ASK_YTD_SALES_AND_AR_OVERDUE_QUESTION, steps);
}
