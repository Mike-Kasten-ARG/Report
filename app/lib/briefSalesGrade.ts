import {
  buildExecutiveExceptions,
  buildMorningBrief,
  finiteNumberOrNull,
  salesGradeToFlag,
  yoySalesPct,
  type ExecutiveException,
} from "./executiveExceptions";
import { applyPredictionsToBrief } from "./predictive/brief";
import {
  DEFAULT_SALES_SCORE_WEIGHTS,
  buildSalesScore,
  parseSalesScoreWeightsFromSearch,
  salesLetterGrade,
  salesScoreFromTotals,
  yoyPct,
  yoyPctToScore,
  type SalesScoreWeights,
} from "./salesScorecard";

export { finiteNumberOrNull, isPlaceholderGradeLetter, scoredSalesGrade } from "./executiveExceptions";

export function ytdVsLytdPctFromWindows(ytd: number, lytd: number): number {
  if (!lytd) return ytd ? 1 : 0;
  return (ytd - lytd) / Math.abs(lytd);
}

/**
 * Score YTD vs LYTD from the windows the progressive Brief actually has.
 * Do not invent last-year GP/customers — missing priors stay unused so they
 * cannot score 100 just because LYTD GP was never loaded.
 */
export function salesGradeFromBriefWindows(
  input: {
    ytd?: unknown;
    lytd?: unknown;
    ytdGp?: unknown;
    lytdGp?: unknown;
    salesScoreTotals?: {
      sales?: unknown;
      salesLy?: unknown;
      gp?: unknown;
      gpLy?: unknown;
      invoices?: unknown;
      invoicesLy?: unknown;
      customers?: unknown;
      customersLy?: unknown;
    } | null;
  },
  weights?: SalesScoreWeights | null
) {
  const scoreTotals = input && input.salesScoreTotals;
  const mix =
    weights &&
    weights.sales + weights.gp + weights.gpPct + weights.customers + weights.avgInvoice === 100
      ? weights
      : DEFAULT_SALES_SCORE_WEIGHTS;
  if (scoreTotals && finiteNumberOrNull(scoreTotals.salesLy) != null) {
    const built = salesScoreFromTotals(
      {
        sales: Number(scoreTotals.sales) || 0,
        salesLy: Number(scoreTotals.salesLy) || 0,
        gp: Number(scoreTotals.gp) || 0,
        gpLy: Number(scoreTotals.gpLy) || 0,
        invoices: Number(scoreTotals.invoices) || 0,
        invoicesLy: Number(scoreTotals.invoicesLy) || 0,
        customers: Number(scoreTotals.customers) || 0,
        customersLy: Number(scoreTotals.customersLy) || 0,
      },
      mix
    );
    const score = built.usableWeight > 0 ? built.score : null;
    const grade = salesLetterGrade(score);
    return { score: score, letter: grade.letter, label: grade.label, usableWeight: built.usableWeight };
  }
  const ytd = Number(input && input.ytd) || 0;
  const lytd = finiteNumberOrNull(input && input.lytd);
  if (lytd == null) {
    return {
      score: null as number | null,
      letter: "—",
      label: "Unscored vs last year",
      usableWeight: 0,
      partial: false,
      scopeNote: "",
    };
  }
  const ytdGp = finiteNumberOrNull(input && input.ytdGp);
  const lytdGp = finiteNumberOrNull(input && input.lytdGp);
  const useGp = ytdGp != null && lytdGp != null;
  // $0 GP on a billed book looks like 0% margin. Only pass GP when both years exist.
  const built = useGp
    ? salesScoreFromTotals(
        {
          sales: ytd,
          salesLy: lytd,
          gp: ytdGp,
          gpLy: lytdGp,
          invoices: 0,
          invoicesLy: 0,
          customers: 0,
          customersLy: 0,
        },
        mix
      )
    : buildSalesScore(
        {
          sales: yoyPctToScore(ytd, lytd),
          gp: null,
          gpPct: null,
          customers: null,
          avgInvoice: null,
        },
        mix,
        {
          sales: ytd,
          gp: null,
          gpPct: null,
          customers: null,
          avgInvoice: null,
        },
        {
          sales: lytd,
          gp: null,
          gpPct: null,
          customers: null,
          avgInvoice: null,
        },
        {
          sales: yoyPct(ytd, lytd),
          gp: null,
          gpPct: null,
          customers: null,
          avgInvoice: null,
        }
      );
  const score = built.usableWeight > 0 ? built.score : null;
  const grade = salesLetterGrade(score);
  return {
    score: score,
    letter: grade.letter,
    label: grade.label,
    usableWeight: built.usableWeight,
    partial: true,
    scopeNote: "Sales and GP only. The Sales Scorecard also scores customers and average invoice.",
  };
}

const SALES_EXCEPTION_IDS: Record<string, boolean> = {
  "sales-grade": true,
  ytd: true,
  "sales-mom": true,
  "ar-overdue": true,
};

function sortExceptions(rows: ExecutiveException[]) {
  rows.sort(function (a, b) {
    if (b.severity !== a.severity) return b.severity - a.severity;
    return a.id < b.id ? -1 : 1;
  });
  return rows.slice(0, 7);
}

/**
 * After core (this year, no LYTD grade) merges with slices (LYTD + ops),
 * replace the placeholder "— · 0.0/100" sales-grade with the real YoY score.
 */
export function applyMergedBriefSalesGrade(merged: any, weights?: SalesScoreWeights | null) {
  if (!merged) return merged;
  const lytd = finiteNumberOrNull(merged.lytd);
  const scoreLy =
    merged.salesScoreTotals && merged.salesScoreTotals.salesLy != null
      ? finiteNumberOrNull(merged.salesScoreTotals.salesLy)
      : null;
  if (lytd == null && scoreLy == null) return merged;

  const graded = salesGradeFromBriefWindows(merged, weights);
  merged.gradeLetter = graded.letter;
  merged.gradeScore = graded.score;
  merged.gradeLabel = graded.label;
  merged.gradePartial = graded.partial === true;
  merged.gradeScopeNote = graded.scopeNote || "";
  // Derive from the merged windows once LYTD is present. Passing a missing
  // LYTD through ytdVsLytdPctFromWindows reports 100% ahead.
  if (lytd != null) {
    merged.ytdVsLytdPct = ytdVsLytdPctFromWindows(Number(merged.ytd) || 0, lytd);
  }

  const kept: any[] = [];
  const existing = Array.isArray(merged.exceptions) ? merged.exceptions : [];
  for (let i = 0; i < existing.length; i++) {
    const id = existing[i] && existing[i].id;
    if (!id || SALES_EXCEPTION_IDS[id]) continue;
    kept.push(existing[i]);
  }
  const arReady = finiteNumberOrNull(merged.arOverdue) != null && merged.arOverdueReady !== false;
  const salesRows = buildExecutiveExceptions({
    gradeLetter: graded.letter,
    gradeScore: graded.score,
    gradeLabel: graded.label,
    ytd: Number(merged.ytd) || 0,
    lytd: lytd,
    ytdVsLytdPct: merged.ytdVsLytdPct,
    momDelta: merged.momDelta,
    syncGapMonth: merged.syncGapMonth,
    ar: arReady ? merged.ar : null,
    arOverdue: arReady ? merged.arOverdue : null,
    arOverduePct: arReady ? merged.arOverduePct : null,
    exceptionsReady: merged.exceptionsReady !== false,
    hrefs: merged.hrefs,
  });
  merged.exceptions = sortExceptions(salesRows.concat(kept));

  const brief = applyPredictionsToBrief(buildMorningBrief(merged, merged.exceptions), merged.predictions || []);
  merged.mikeBrief = brief;
  merged.mikeSays = brief.text;
  merged.health = brief.health;
  return merged;
}

/** Prefer billed YTD/LYTD windows so the brief cannot stay on a leftover 0.0%. */
export function briefYtdVsLytdPct(data: { ytd?: unknown; lytd?: unknown; ytdVsLytdPct?: unknown } | null) {
  const fromWindows = yoySalesPct({
    ytd: data && data.ytd,
    lytd: data && data.lytd,
    ytdVsLytdPct: null,
  });
  if (fromWindows != null) return fromWindows;
  return yoySalesPct(data);
}

/**
 * Drop a leftover chrome-first sales-grade card when the live snap would not
 * flag (C+ ~64, unscored, or 0.0 while dollars are ahead of last year).
 */
export function filterBriefExceptions(rows: any[] | null | undefined, snap: any) {
  const list = Array.isArray(rows) ? rows : [];
  const flag = salesGradeToFlag(snap);
  const out: any[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (row && row.id === "sales-grade" && !flag) continue;
    out.push(row);
  }
  return out;
}

export function briefWeightsFromSuffix(suffix: string): SalesScoreWeights {
  const raw = String(suffix || "");
  const q = raw.charAt(0) === "?" ? raw.slice(1) : raw;
  return parseSalesScoreWeightsFromSearch(new URLSearchParams(q));
}
