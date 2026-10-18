import { COPY } from "../copy/format";
import { scrubJsDateDumps } from "../format/display";
import { withTenantField } from "../tenantScopeQuery";
import type { Prediction, PredictionMethod, PredictionSample } from "./types";
import { confidenceBand, predictionSentence } from "./rules";

export function defaultConfidenceReason(
  _band: Prediction["confidence"],
  _pct: number,
  insufficient: boolean,
  _method: PredictionMethod
) {
  if (insufficient) {
    return "Insufficient data — this score is not a reliability forecast.";
  }
  return COPY.ruleBasedConfidenceExplain;
}

export function makePrediction(opts: {
  type: Prediction["type"];
  typeLabel: string;
  subjectKey: string;
  title: string;
  forecast: string;
  confidencePct: number;
  drivers: string[];
  action: string;
  href: string;
  subject?: Prediction["subject"];
  metrics?: Prediction["metrics"];
  method?: PredictionMethod;
  insufficientData?: boolean;
  dataUsed?: string[];
  minSample?: PredictionSample | null;
  confidenceReason?: string;
  calculatedAt?: string;
  tenant?: string;
}): Prediction {
  const pct = Math.max(0, Math.min(100, Math.round(opts.confidencePct)));
  const insufficient = !!opts.insufficientData;
  const band: Prediction["confidence"] = insufficient ? "Low" : confidenceBand(pct);
  const method: PredictionMethod = opts.method || "rules";
  const drivers = opts.drivers.filter(Boolean).slice(0, 4).map(function (row) {
    return scrubJsDateDumps(row);
  });
  return withTenantField({
    id: opts.type + ":" + opts.subjectKey,
    type: opts.type,
    typeLabel: opts.typeLabel,
    kind: "prediction",
    title: scrubJsDateDumps(opts.title),
    forecast: predictionSentence(opts.forecast),
    confidence: band,
    confidencePct: insufficient ? 0 : pct,
    drivers: drivers,
    action: opts.action,
    href: opts.href,
    subject: opts.subject,
    metrics: opts.metrics,
    method: method,
    insufficientData: insufficient,
    dataUsed: (opts.dataUsed && opts.dataUsed.length ? opts.dataUsed : drivers).slice(0, 6),
    minSample: opts.minSample || null,
    confidenceReason:
      opts.confidenceReason || defaultConfidenceReason(band, insufficient ? 0 : pct, insufficient, method),
    calculatedAt: opts.calculatedAt || new Date().toISOString(),
  }, opts.tenant, !!opts.tenant);
}
