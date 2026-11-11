import {
  ASK_FILL_BACKORDER_QUESTION,
  renderAskRequestedMetrics,
  requestedAskMetricIds,
} from "./metrics";

export function isAskFillBackorderQuestion(question: string) {
  const ids = requestedAskMetricIds(question);
  return ids.indexOf("fill_rate") >= 0 && ids.indexOf("backorders") >= 0;
}

/** Rates already on Operations Overview, plus open-backorder dollars when Backorders returned them. */
export function renderAskFillBackorder(payloads: unknown[]) {
  return renderAskRequestedMetrics(ASK_FILL_BACKORDER_QUESTION, null, payloads);
}
