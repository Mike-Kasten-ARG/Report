import { formatMorningBriefText, type MorningBrief, type MorningBriefAction } from "../executiveExceptions";
import { topPredictions } from "./rules";
import type { Prediction, PredictorGroup, PredictResult } from "./types";

export function briefPredictions(result: PredictResult | null | undefined, limit = 8): Prediction[] {
  if (!result || !Array.isArray(result.predictions)) return [];
  return topPredictions(result.predictions, limit);
}

export function applyPredictionsToBrief(brief: MorningBrief, predictions: Prediction[]): MorningBrief {
  const usable = (predictions || []).filter(function (row) {
    return row && !row.insufficientData;
  });
  const top = topPredictions(usable, 1)[0];
  if (!top) return brief;
  const forecastBody = String(top.forecast || "").replace(/^(prediction|forecast)\s*:\s*/i, "");
  const forecastDriver = "Forecast: " + forecastBody;
  const drivers = brief.drivers ? brief.drivers.slice() : [];
  let hasForecast = false;
  for (let i = 0; i < drivers.length; i++) {
    if (/forecast/i.test(drivers[i])) {
      hasForecast = true;
      break;
    }
  }
  if (!hasForecast) {
    if (drivers.length >= 3) drivers[drivers.length - 1] = forecastDriver;
    else drivers.push(forecastDriver);
  }
  const actions: MorningBriefAction[] = brief.actions ? brief.actions.slice() : [];
  let hasAction = false;
  for (let i = 0; i < actions.length; i++) {
    if (actions[i].href === top.href) {
      hasAction = true;
      break;
    }
  }
  if (!hasAction && actions.length < 3) {
    actions.push({ label: "Forecast action: " + top.action, href: top.href });
  }
  const next = {
    health: brief.health,
    headline: brief.headline,
    drivers: drivers.slice(0, 3),
    actions: actions.slice(0, 3),
  };
  const subject = top.subject;
  const kind = subject && subject.kind ? String(subject.kind) : "";
  const customerId =
    kind === "customer" || kind === "account" || kind === "customer-line"
      ? String(subject && subject.key ? String(subject.key).split("|")[0] : "").trim()
      : "";
  const accountName = kind === "customer-line"
    ? String(subject && subject.name ? subject.name : "").split(" · ")[0]
    : kind === "customer" || kind === "account"
      ? String(subject && subject.name ? subject.name : "")
      : "";
  return {
    health: next.health,
    headline: next.headline,
    drivers: next.drivers,
    actions: next.actions,
    text: formatMorningBriefText(next),
    nteCustomerId: customerId || null,
    accountName: accountName || null,
  };
}

export function predictionBriefLines(groups: PredictorGroup[], limit = 8) {
  const lines: string[] = [];
  let n = 0;
  for (let i = 0; i < groups.length && n < limit; i++) {
    const group = groups[i];
    if (group.skipped) {
      lines.push(group.typeLabel + " — skipped: " + (group.skipReason || "unavailable"));
      n += 1;
      continue;
    }
    if (!group.items.length) {
      lines.push(group.typeLabel + " — no forecast signal from the current books");
      n += 1;
      continue;
    }
    const item = group.items[0];
    if (item.insufficientData) {
      lines.push(group.typeLabel + " — insufficient data: " + (item.confidenceReason || item.forecast));
      n += 1;
      continue;
    }
    lines.push(
      "PREDICTION · " +
        group.typeLabel +
        " · Rule-based " +
        (item.confidence === "High" ? "High" : item.confidence === "Low" ? "Low" : "Medium") +
        " · " +
        (item.method || "rules") +
        ": " +
        item.forecast
    );
    n += 1;
  }
  return lines;
}
