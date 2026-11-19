import { COPY, formatForecastConfidence } from "../lib/copy/format";
import { formatRelativeTime } from "../lib/format/display";
import { LocalTimestamp } from "./LocalTimestamp";

export type PredictionCredibilityItem = {
  confidence?: string;
  method?: string;
  insufficientData?: boolean;
  dataUsed?: string[];
  minSample?: { required: number; actual: number; unit: string } | null;
  confidenceReason?: string;
  confidenceExplain?: string;
  calculatedAt?: string;
  drivers?: string[];
};

function methodLabel(method?: string) {
  if (method === "ai") return "Ask Mike interpretation";
  if (method === "trend") return "Trend";
  return "Rules";
}

export function PredictionCredibility({ item }: { item: PredictionCredibilityItem }) {
  const sample = item.minSample;
  const used = item.dataUsed && item.dataUsed.length ? item.dataUsed : item.drivers || [];
  const when = item.calculatedAt;
  return (
    <div className="ui-forecast mt-2 space-y-1">
      {item.insufficientData ? (
        <p className="ui-insufficient-flag text-[11px] font-semibold text-yellow-200">
          Not enough history to flag this
        </p>
      ) : null}
      <details className="mt-1">
        <summary className="cursor-pointer text-[11px] text-m-text-muted">Why this was flagged</summary>
        <div className="mt-1 space-y-1">
          <p className="text-[11px] text-m-text-muted">
            {methodLabel(item.method)}
            {item.confidence ? " · " + formatForecastConfidence(item.confidence) : ""}
          </p>
          <p className="text-[11px] text-m-text-muted">
            {item.confidenceExplain || item.confidenceReason || COPY.ruleBasedConfidenceExplain}
          </p>
          {sample ? (
            <p className="text-[11px] text-m-text-muted">
              Sample: {String(sample.actual)} / {String(sample.required)} {sample.unit}
            </p>
          ) : null}
          {used.length ? (
            <p className="text-[11px] text-m-text-muted">Data used: {used.slice(0, 4).join(" · ")}</p>
          ) : null}
          {when ? (
            <p className="text-[10px] text-m-text-muted">
              Last calculated <LocalTimestamp value={when} />
              {formatRelativeTime(when) ? " · " + formatRelativeTime(when) : ""}
            </p>
          ) : null}
        </div>
      </details>
    </div>
  );
}
