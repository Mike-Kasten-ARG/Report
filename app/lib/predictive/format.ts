import { scrubJsDateDumps } from "../format/display";
import type { Prediction, PredictionMethod, PredictionSample } from "./types";
import { predictionSentence } from "./rules";

export function defaultConfidenceReason(
  band: Prediction["confidence"],
  pct: number,
  insufficient: boolean,
  method: PredictionMethod
) {
  if (insufficient) {
    return "Insufficient data — this score is not a reliability forecast.";
  }
  const source =
    method === "ai"
      ? "Ask Mike interpretation"
      : method === "trend"
        ? "recent trend math"
        : "rule thresholds on the nightly books";
  if (band === "High") {
    return "High (" + String(pct) + "%) because multiple " + source + " cleared the risk cutoffs.";
  }
  if (band === "Med") {
    return "Medium (" + String(pct) + "%) because some " + source + " fired, but the sample or mix is mixed.";
  }
  return "Low (" + String(pct) + "%) because " + source + " stayed under the medium band.";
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
}): Prediction {
  const pct = Math.max(0, Math.min(100, Math.round(opts.confidencePct)));
  const insufficient = !!opts.insufficientData;
  const band: Prediction["confidence"] = insufficient
    ? "Low"
    : pct >= 75
      ? "High"
      : pct >= 50
        ? "Med"
        : "Low";
  const method: PredictionMethod = opts.method || "rules";
  const drivers = opts.drivers.filter(Boolean).slice(0, 4).map(function (row) {
    return scrubJsDateDumps(row);
  });
  return {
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
  };
}
