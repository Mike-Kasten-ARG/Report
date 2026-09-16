import type { Prediction } from "./types";
import { predictionSentence } from "./rules";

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
}): Prediction {
  const pct = Math.max(0, Math.min(100, Math.round(opts.confidencePct)));
  const band: Prediction["confidence"] = pct >= 75 ? "High" : pct >= 50 ? "Med" : "Low";
  return {
    id: opts.type + ":" + opts.subjectKey,
    type: opts.type,
    typeLabel: opts.typeLabel,
    kind: "prediction",
    title: opts.title,
    forecast: predictionSentence(opts.forecast),
    confidence: band,
    confidencePct: pct,
    drivers: opts.drivers.filter(Boolean).slice(0, 4),
    action: opts.action,
    href: opts.href,
    subject: opts.subject,
    metrics: opts.metrics,
  };
}
