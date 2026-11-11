import { formatDate, formatDays, formatMoneyCompact, formatNumber, formatPct, scrubJsDateDumps } from "../format/display";
import type { ConfidenceBand, Prediction, PredictorGroup, PredictorId } from "./types";
import { CRM_PREDICTORS, PREDICT_ITEM_LIMIT, PREDICTORS } from "./types";

export const MIN_SUPPLIER_SAMPLE = 3;

export function confidenceBand(score: number): ConfidenceBand {
  if (score >= 75) return "High";
  if (score >= 50) return "Med";
  return "Low";
}

export function clampScore(score: number) {
  if (!Number.isFinite(score)) return 0;
  if (score < 0) return 0;
  if (score > 100) return 100;
  return Math.round(score);
}

export function moneyLabel(value: number) {
  return formatMoneyCompact(value, "$0");
}

export function dateLabel(value: unknown, empty = "n/a") {
  return formatDate(value, empty);
}

export function qtyLabel(value: number, digits = 1) {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 100) return formatNumber(n, { digits: 0, empty: "0" });
  return (Math.round(n * Math.pow(10, digits)) / Math.pow(10, digits)).toFixed(digits);
}

export function pctLabel(value: number, digits = 0) {
  if (!Number.isFinite(value)) return "n/a";
  return formatPct(value, { digits: digits, empty: "n/a" });
}

export function daysLabel(value: number) {
  return formatDays(value, "0 days");
}

/** Cover weeks needed from velocity + vendor lead time (fallback = 4-week inventory cover). */
export function coverWeeksFromLead(leadDays: number | null, fallbackWeeks: number) {
  const fb = fallbackWeeks > 0 ? fallbackWeeks : 4;
  if (leadDays == null || !Number.isFinite(leadDays) || leadDays <= 0) return fb;
  return Math.max(fb, leadDays / 7);
}

export function shortVsCover(oh: number, incoming: number, avgWeekly: number, coverWeeks: number) {
  const need = Math.max(0, avgWeekly * coverWeeks);
  return Math.max(0, need - Math.max(0, oh) - Math.max(0, incoming));
}

export function excessVsCover(oh: number, need: number) {
  return Math.max(0, Math.max(0, oh) - Math.max(0, need));
}

/** True when a SKU is stocked in 2+ real warehouses. */
export function hasLocationSplit(warehouses: string[]) {
  const seen: string[] = [];
  for (let i = 0; i < warehouses.length; i++) {
    const w = String(warehouses[i] || "").trim();
    if (!w || w.toLowerCase() === "unknown") continue;
    if (seen.indexOf(w) < 0) seen.push(w);
  }
  return seen.length >= 2;
}

export type ImbalanceInput = {
  surplusWh: string;
  surplusOh: number;
  deficitWh: string;
  deficitOh: number;
  totalOh: number;
};

/** Surplus warehouse holds most of the stock while another location is empty/thin. */
export function isLocationImbalance(row: ImbalanceInput) {
  if (!(row.totalOh > 0) || !(row.surplusOh > 0)) return false;
  if (row.surplusWh === row.deficitWh) return false;
  const share = row.surplusOh / row.totalOh;
  const thin = row.deficitOh <= 0 || row.surplusOh >= 4 * Math.max(1, row.deficitOh);
  return share >= 0.7 && thin;
}

export type { ChurnInput } from "./churn";
export { churnScore } from "./churn";

export type BuyGapInput = {
  invoices: number;
  daysSinceLine: number;
  typicalGapDays: number;
  daysSinceAny: number;
  lineSales: number;
};

export function typicalGapDays(firstBuy: string, lastBuy: string, invoices: number) {
  if (!(invoices >= 2)) return 0;
  const first = Date.parse(firstBuy);
  const last = Date.parse(lastBuy);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first) return 0;
  const span = (last - first) / 86400000;
  return span / Math.max(1, invoices - 1);
}

export function buyGapThreshold(typical: number) {
  const doubled = typical > 0 ? typical * 2 : 60;
  if (doubled < 45) return 45;
  if (doubled > 120) return 120;
  return doubled;
}

export function isBuyGap(row: BuyGapInput) {
  if (!(row.invoices >= 3)) return false;
  if (!(row.lineSales > 0)) return false;
  if (!(row.daysSinceAny >= 0 && row.daysSinceAny <= 45)) return false;
  const threshold = buyGapThreshold(row.typicalGapDays);
  return row.daysSinceLine >= threshold;
}

export type CollectionsInput = {
  openAr: number;
  overdue: number;
  currentAge: number;
  aged61: number;
  aged91: number;
};

/** New invoices still landing while the book is slipping into 61+/91+. */
export function collectionsAcceleration(row: CollectionsInput) {
  if (!(row.openAr > 0)) return 0;
  const overduePct = row.overdue / row.openAr;
  const agedShare = row.aged61 / row.openAr;
  const oldShare = row.aged91 / row.openAr;
  const hasFresh = row.currentAge > 0;
  if (hasFresh && agedShare >= 0.4 && overduePct >= 0.15) {
    return clampScore(55 + agedShare * 40 + Math.min(15, overduePct * 30));
  }
  if (hasFresh && oldShare >= 0.25 && row.aged91 > row.currentAge) {
    return clampScore(50 + oldShare * 45);
  }
  if (overduePct >= 0.35 && row.aged91 > 0) {
    return clampScore(45 + overduePct * 50);
  }
  return 0;
}

function rateOrNull(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return null;
  return value > 1 ? value / 100 : value;
}

export function supplierRiskScore(opts: {
  openCount: number;
  overdueOpens: number | null;
  pctComplete: number | null;
  fillPct: number | null;
  onTimePct: number | null;
  completedCount?: number | null;
  lineCount?: number | null;
  allowReceiptOnTimeProxy?: boolean;
}) {
  const open = Math.max(0, opts.openCount);
  const completed = Math.max(0, Number(opts.completedCount) || 0);
  const lines = Math.max(0, Number(opts.lineCount) || 0);
  const overdue = opts.overdueOpens == null ? 0 : Math.max(0, opts.overdueOpens);
  const overdueShare = open > 0 ? overdue / open : 0;
  const invoiceFill = rateOrNull(opts.fillPct);
  // Zero completed lines is not a 0% fill rate — that was scoring Med on empty books.
  const poFill = completed > 0 ? rateOrNull(opts.pctComplete) : null;
  const fill = invoiceFill != null ? invoiceFill : poFill;
  const onTime =
    rateOrNull(opts.onTimePct) != null
      ? rateOrNull(opts.onTimePct)
      : opts.allowReceiptOnTimeProxy === false
        ? null
        : open > 0
          ? 1 - overdueShare
          : null;
  const sampleActual = open + completed;
  const hasExternalSample = invoiceFill != null || opts.onTimePct != null;
  const insufficient = sampleActual < MIN_SUPPLIER_SAMPLE && !hasExternalSample;
  let score = 0;
  if (!insufficient) {
    if (overdueShare >= 0.25) score += 35 + Math.min(20, overdueShare * 40);
    if (fill != null && fill < 0.9) score += 30 + Math.min(20, (0.9 - fill) * 80);
    if (onTime != null && onTime < 0.85) score += 25 + Math.min(15, (0.85 - onTime) * 60);
  }
  return {
    score: insufficient ? 0 : clampScore(score),
    overdueShare: overdueShare,
    fill: fill,
    onTime: onTime,
    insufficient: insufficient,
    sampleActual: sampleActual,
    sampleRequired: MIN_SUPPLIER_SAMPLE,
    completedCount: completed,
    lineCount: lines,
    confidenceReason: insufficient
      ? "Need at least " +
        String(MIN_SUPPLIER_SAMPLE) +
        " open POs or completed lines (or invoice fill / on-time receipts). Have " +
        String(sampleActual) +
        " PO-line samples."
      : "",
  };
}

export function emptyGroup(
  type: PredictorId,
  skipReason: string | null
): PredictorGroup {
  const def =
    PREDICTORS.filter(function (row) {
      return row.id === type;
    })[0] ||
    CRM_PREDICTORS.filter(function (row) {
      return row.id === type;
    })[0];
  return {
    type: type,
    typeLabel: def ? def.typeLabel : type,
    category: def ? def.category : "inventory",
    tabId: def ? def.tabId : "",
    skipped: !!skipReason,
    skipReason: skipReason,
    items: [],
  };
}

export function isOpenCrmQuoteStatus(status: string) {
  const raw = String(status || "")
    .trim()
    .toLowerCase();
  if (!raw) return true;
  if (raw.indexOf("closed") >= 0 || raw.indexOf("expired") >= 0) return false;
  return !/^(won|lost|void|rejected|cancelled|canceled|converted|dead)$/.test(raw);
}

export function pipelineSlipScore(row: {
  stage: string;
  daysToClose: number | null;
  ageDays: number | null;
  amount: number;
  probability: number | null;
  quoteCount: number;
}) {
  if (row.stage !== "Lead" && row.stage !== "Quote") return 0;
  let score = 0;
  if (row.daysToClose != null && row.daysToClose < 0) {
    score = 60 + Math.min(25, Math.abs(row.daysToClose));
  } else if (row.daysToClose != null && row.daysToClose <= 7) {
    score = row.stage === "Lead" ? 62 : 52;
  } else if (row.daysToClose != null && row.daysToClose <= 14 && row.stage === "Lead") {
    score = 55;
  } else if (row.daysToClose == null && row.ageDays != null && row.ageDays >= 90) {
    score = 64;
  } else if (row.daysToClose == null && row.ageDays != null && row.ageDays >= 60) {
    score = 54;
  }
  if (score > 0 && row.stage === "Quote" && !(row.quoteCount > 0)) score += 8;
  if (
    score > 0 &&
    row.probability != null &&
    row.probability < 30 &&
    row.daysToClose != null &&
    row.daysToClose <= 14
  ) {
    score += 10;
  }
  return clampScore(score);
}

/** Future expiry-risk window: expiry date >= today and within this many days. */
export const QUOTE_EXPIRY_RISK_WINDOW_DAYS = 21;

export function classifyQuoteExpiry(
  daysToExpiry: number | null
): "future_risk" | "expired" | "none" {
  if (daysToExpiry == null || !Number.isFinite(daysToExpiry)) return "none";
  if (daysToExpiry < 0) return "expired";
  if (daysToExpiry <= QUOTE_EXPIRY_RISK_WINDOW_DAYS) return "future_risk";
  return "none";
}

export function quoteExpiryScore(row: { daysToExpiry: number | null; status: string }) {
  if (!isOpenCrmQuoteStatus(row.status)) return 0;
  if (classifyQuoteExpiry(row.daysToExpiry) !== "future_risk") return 0;
  if (row.daysToExpiry == null) return 0;
  if (row.daysToExpiry <= 7) return 65;
  if (row.daysToExpiry <= 14) return 55;
  if (row.daysToExpiry <= QUOTE_EXPIRY_RISK_WINDOW_DAYS) return 50;
  return 0;
}

export function accountHoldScore(row: { creditHold: boolean; openOppCount: number; openOppAmount: number }) {
  if (!row.creditHold) return 0;
  let score = 62;
  if (row.openOppCount > 0) score += 12;
  if (row.openOppAmount >= 10000) score += 8;
  return clampScore(score);
}

export function prospectStallScore(row: {
  status: string;
  ageDays: number | null;
  hasEmail: boolean;
  hasPhone: boolean;
  hasOpportunity: boolean;
}) {
  const status = String(row.status || "").trim().toLowerCase();
  if (status && status !== "open") return 0;
  if (row.ageDays == null || row.ageDays < 14) return 0;
  let score = 40;
  if (row.ageDays >= 90) score += 30;
  else if (row.ageDays >= 45) score += 20;
  else if (row.ageDays >= 21) score += 12;
  if (!row.hasEmail && !row.hasPhone) score += 10;
  if (!row.hasOpportunity) score += 6;
  return clampScore(score);
}

export function contactGapScore(row: {
  openOpp: boolean;
  hasContactId: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
}) {
  if (!row.openOpp) return 0;
  if (row.hasContactId && (row.hasEmail || row.hasPhone)) return 0;
  let score = 52;
  if (!row.hasContactId) score += 10;
  if (!row.hasEmail && !row.hasPhone) score += 10;
  return clampScore(score);
}

export function sortPredictions(rows: Prediction[]) {
  return rows.slice().sort(function (a, b) {
    if (b.confidencePct !== a.confidencePct) return b.confidencePct - a.confidencePct;
    return a.id < b.id ? -1 : 1;
  });
}

export function limitPredictions(rows: Prediction[], limit = PREDICT_ITEM_LIMIT) {
  return sortPredictions(rows).slice(0, limit);
}

export function flattenGroups(groups: PredictorGroup[]) {
  const out: Prediction[] = [];
  for (let i = 0; i < groups.length; i++) {
    const items = groups[i].items;
    for (let j = 0; j < items.length; j++) out.push(items[j]);
  }
  return sortPredictions(out);
}

export function topPredictions(rows: Prediction[], n: number) {
  return sortPredictions(rows).slice(0, n);
}

export function predictionSentence(body: string) {
  const text = scrubJsDateDumps(String(body || "")).trim();
  if (!text) return "Prediction: not enough dashboard data to forecast this.";
  if (/^prediction\b/i.test(text) || /^forecast\b/i.test(text)) return text;
  return "Prediction: " + text;
}
