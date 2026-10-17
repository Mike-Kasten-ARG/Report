import { COPY, formatForecastConfidence } from "../copy/format";
import type { Prediction, PredictorGroup, PredictResult } from "./types";

/** Shown to users. Internal `confidencePct` is a sort key, not a probability. */
export const RULE_BASED_CONFIDENCE_EXPLAIN = COPY.ruleBasedConfidenceExplain;

export type PublicConfidenceLabel = "High" | "Medium" | "Low";

export function publicConfidenceLabel(band: string | null | undefined): PublicConfidenceLabel {
  const key = String(band || "").trim().toLowerCase();
  if (key === "high") return "High";
  if (key === "low") return "Low";
  return "Medium";
}

export type PublicPrediction = {
  id: string;
  type: Prediction["type"];
  typeLabel: string;
  kind: Prediction["kind"];
  title: string;
  forecast: string;
  confidence: PublicConfidenceLabel;
  confidenceKind: "rule-based";
  confidenceExplain: string;
  confidenceLabel: string;
  drivers: string[];
  action: string;
  href: string;
  method: Prediction["method"];
  insufficientData: boolean;
  dataUsed: string[];
  minSample: Prediction["minSample"];
  confidenceReason: string;
  calculatedAt: string;
  subject?: Prediction["subject"];
  metrics?: Prediction["metrics"];
};

export function publicPrediction(item: Prediction): PublicPrediction {
  const confidence = publicConfidenceLabel(item.confidence);
  const explain = item.insufficientData
    ? item.confidenceReason || "Insufficient data — this score is not a reliability forecast."
    : RULE_BASED_CONFIDENCE_EXPLAIN;
  return {
    id: item.id,
    type: item.type,
    typeLabel: item.typeLabel,
    kind: item.kind,
    title: item.title,
    forecast: item.forecast,
    confidence: confidence,
    confidenceKind: "rule-based",
    confidenceExplain: explain,
    confidenceLabel: formatForecastConfidence(item.confidence),
    drivers: item.drivers,
    action: item.action,
    href: item.href,
    method: item.method,
    insufficientData: item.insufficientData,
    dataUsed: item.dataUsed,
    minSample: item.minSample,
    confidenceReason: explain,
    calculatedAt: item.calculatedAt,
    subject: item.subject,
    metrics: item.metrics,
  };
}

/** Compact Ask Mike tool payload — no internal sort score. */
export function askMikePrediction(item: Prediction) {
  const row = publicPrediction(item);
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    forecast: row.forecast,
    confidence: row.confidence,
    confidenceKind: row.confidenceKind,
    confidenceExplain: row.confidenceExplain,
    drivers: row.drivers,
    action: row.action,
    href: row.href,
  };
}

export function publicPredictGroup(group: PredictorGroup) {
  return {
    type: group.type,
    typeLabel: group.typeLabel,
    category: group.category,
    tabId: group.tabId,
    skipped: group.skipped,
    skipReason: group.skipReason,
    items: group.items.map(publicPrediction),
  };
}

export function toPublicPredictResult(result: PredictResult) {
  return {
    asOf: result.asOf,
    labeled: true as const,
    disclaimer: result.disclaimer,
    groups: result.groups.map(publicPredictGroup),
    predictions: result.predictions.map(publicPrediction),
  };
}

export function predictionHasConfidencePercent(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value !== "object") return false;
  return Object.prototype.hasOwnProperty.call(value, "confidencePct");
}
