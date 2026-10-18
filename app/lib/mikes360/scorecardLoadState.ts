/**
 * Customer 360 scorecard / sales KPI read — loading, error, and a genuine
 * unscored account are different states. The UI must never paint "Unscored"
 * or $0 while a request is in flight or after a failed fetch.
 */

import { customerLetterGrade } from "./customerBrief";

export const SCORECARD_RETRY_LABEL = "Couldn't load — Retry";

export type ScorecardLoadStatus = "loading" | "error" | "ready";
export type ScorecardPresentStatus = "loading" | "error" | "unscored" | "scored";
export type SalesLoadStatus = "loading" | "error" | "ready";

export type ScorecardPresentation = {
  status: ScorecardPresentStatus;
  letter: string;
  label: string;
  score: number | null;
  showUnscored: boolean;
};

export type SalesPresentation = {
  status: SalesLoadStatus;
  ytd: number | null;
  lytd: number | null;
  showZero: boolean;
};

export function presentCustomerScorecard(opts: {
  status: ScorecardLoadStatus;
  score?: number | null;
  error?: string | null;
}): ScorecardPresentation {
  if (opts.status === "loading") {
    return { status: "loading", letter: "", label: "Loading scorecard", score: null, showUnscored: false };
  }
  if (opts.status === "error") {
    return { status: "error", letter: "", label: SCORECARD_RETRY_LABEL, score: null, showUnscored: false };
  }
  const score = opts.score == null ? null : Number(opts.score);
  const usable = score != null && Number.isFinite(score);
  const grade = customerLetterGrade(usable ? score : null);
  return {
    status: usable ? "scored" : "unscored",
    letter: grade.letter,
    label: grade.label,
    score: usable ? score : null,
    showUnscored: !usable,
  };
}

export function presentCustomerSales(opts: {
  status: SalesLoadStatus;
  ytd?: number | null;
  lytd?: number | null;
}): SalesPresentation {
  if (opts.status === "loading" || opts.status === "error") {
    return { status: opts.status, ytd: null, lytd: null, showZero: false };
  }
  const ytd = opts.ytd == null || !Number.isFinite(Number(opts.ytd)) ? 0 : Number(opts.ytd);
  const lytd = opts.lytd == null || !Number.isFinite(Number(opts.lytd)) ? 0 : Number(opts.lytd);
  return { status: "ready", ytd: ytd, lytd: lytd, showZero: true };
}

export function scorecardLoadFromPayload(payload: {
  scorecardLoad?: string | null;
  scorecard?: { selected?: { score?: unknown } | null } | null;
  error?: string | null;
} | null): ScorecardLoadStatus {
  if (!payload) return "loading";
  if (payload.scorecardLoad === "error") return "error";
  if (payload.scorecardLoad === "ready") return "ready";
  if (payload.scorecardLoad === "loading") return "loading";
  if (payload.error && !payload.scorecard) return "error";
  if (payload.scorecard) return "ready";
  return "loading";
}

export function salesLoadFromPayload(payload: {
  salesLoad?: string | null;
  sales?: { ytd?: unknown } | null;
} | null): SalesLoadStatus {
  if (!payload) return "loading";
  if (payload.salesLoad === "error") return "error";
  if (payload.salesLoad === "ready") return "ready";
  if (payload.salesLoad === "loading") return "loading";
  if (payload.sales) return "ready";
  return "loading";
}
