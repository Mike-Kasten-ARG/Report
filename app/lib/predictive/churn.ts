import { formatMoneyCompact } from "../format/display";
import { PREDICT_ITEM_LIMIT } from "./types";

/** Invoice silence that can still be an emerging drop, not a hardened loss. */
export const CHURN_MIN_GAP_DAYS = 45;

/** Two empty 90-day windows — the account is lost, not slipping. */
export const CHURN_LOST_DAYS = 180;

/** Never headline an account whose baseline is below this dollar floor. */
export const CHURN_MIN_ABSOLUTE_BASELINE = 1000;

/**
 * Scoped-book floor: 0.1% of salesman-scoped LYTD.
 * Combined with {@link CHURN_MIN_ABSOLUTE_BASELINE} via max().
 */
export const CHURN_TENANT_REVENUE_SHARE = 0.001;

/** Last 90 days at or below this share of prior 90 is a sharp recent drop. */
export const CHURN_EMERGING_DROP_RATIO = 0.5;

/** YTD at or below this share of LYTD is a material year-over-year hole. */
export const CHURN_EMERGING_YOY_RATIO = 0.7;

/** SQL candidate cap — ranked by baseline, not by days-since. */
export const CHURN_CANDIDATE_LIMIT = 200;

export const CHURN_EMERGING_ACTION = "Open Customer 360 and call before the gap hardens.";
export const CHURN_WINBACK_ACTION =
  "Open Customer 360 and weigh a win-back call — this account is already quiet.";

export type ChurnBucket = "emerging" | "winback" | "ignore";

export type ChurnInput = {
  daysSinceLast: number;
  prior90Sales: number;
  last90Sales: number;
  ytd: number;
  lytd: number;
};

export type ChurnAccountInput = ChurnInput & {
  cust?: string;
  name?: string;
  lastInvoice?: unknown;
};

export type ChurnTenantContext = {
  /** Salesman-scoped LYTD across the candidate book (window sum). */
  tenantLytd?: number;
  /** Salesman-scoped prior-90 sales across the candidate book. */
  tenantPrior90?: number;
};

export type ClassifiedChurnAccount = {
  bucket: ChurnBucket;
  score: number;
  exposure: number;
  baseline: number;
  recentBaseline: number;
  materiality: number;
  input: ChurnAccountInput;
};

function money(value: number) {
  return formatMoneyCompact(value, "$0");
}

function clampScore(score: number) {
  if (!Number.isFinite(score)) return 0;
  if (score < 0) return 0;
  if (score > 100) return 100;
  return Math.round(score);
}

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function churnMateriality(tenant?: ChurnTenantContext | null) {
  const tenantLytd = num(tenant && tenant.tenantLytd);
  const shareFloor = tenantLytd * CHURN_TENANT_REVENUE_SHARE;
  return Math.max(CHURN_MIN_ABSOLUTE_BASELINE, shareFloor);
}

export function churnBaseline(row: ChurnInput) {
  return Math.max(num(row.prior90Sales), num(row.lytd));
}

export function churnExposure(row: ChurnInput) {
  const last90 = Math.max(0, Number(row.last90Sales) || 0);
  const ytd = Math.max(0, Number(row.ytd) || 0);
  const prior90 = num(row.prior90Sales);
  const lytd = num(row.lytd);
  return Math.max(0, prior90 - last90, lytd - ytd);
}

function emergingScore(row: ChurnInput, exposure: number, baseline: number) {
  const days = Math.max(0, Number(row.daysSinceLast) || 0);
  const dropPct = baseline > 0 ? Math.min(1, exposure / baseline) : 0;
  let score = 58;
  score += Math.round(dropPct * 24);
  if (days >= 60) score += 6;
  if (days >= 90) score += 4;
  if (!(Number(row.last90Sales) > 0) && num(row.prior90Sales) > 0) score += 8;
  return clampScore(score);
}

function winbackScore(row: ChurnInput, materiality: number) {
  const days = Math.max(0, Number(row.daysSinceLast) || 0);
  let score = 42;
  if (days >= 365) score += 6;
  if (num(row.lytd) >= materiality * 5) score += 6;
  return clampScore(Math.min(54, score));
}

export function classifyChurnAccount(
  row: ChurnAccountInput,
  tenant?: ChurnTenantContext | null
): ClassifiedChurnAccount {
  const days = Math.max(0, Number(row.daysSinceLast) || 0);
  const prior90 = num(row.prior90Sales);
  const last90 = Math.max(0, Number(row.last90Sales) || 0);
  const ytd = Math.max(0, Number(row.ytd) || 0);
  const lytd = num(row.lytd);
  const materiality = churnMateriality(tenant);
  const recentBaseline = prior90;
  const baseline = Math.max(prior90, lytd);
  const exposure = churnExposure(row);
  const recentMaterial = recentBaseline >= materiality;
  const historicalMaterial = baseline >= materiality;
  const bothRecentWindowsImmaterial = last90 < materiality && prior90 < materiality;

  const empty: ClassifiedChurnAccount = {
    bucket: "ignore",
    score: 0,
    exposure: exposure,
    baseline: baseline,
    recentBaseline: recentBaseline,
    materiality: materiality,
    input: row,
  };

  if (!historicalMaterial && !recentMaterial) return empty;

  const lost =
    days >= CHURN_LOST_DAYS || (bothRecentWindowsImmaterial && days >= CHURN_MIN_GAP_DAYS);
  if (lost) {
    if (!historicalMaterial) return empty;
    return {
      bucket: "winback",
      score: winbackScore(row, materiality),
      exposure: exposure,
      baseline: baseline,
      recentBaseline: recentBaseline,
      materiality: materiality,
      input: row,
    };
  }

  const sharpRecentDrop = recentMaterial && last90 <= recentBaseline * CHURN_EMERGING_DROP_RATIO;
  const sharpYoy =
    lytd >= materiality &&
    ytd < lytd * CHURN_EMERGING_YOY_RATIO &&
    days >= CHURN_MIN_GAP_DAYS &&
    prior90 + last90 > 0;

  if (sharpRecentDrop || sharpYoy) {
    return {
      bucket: "emerging",
      score: emergingScore(row, exposure, baseline),
      exposure: exposure,
      baseline: baseline,
      recentBaseline: recentBaseline,
      materiality: materiality,
      input: row,
    };
  }

  return empty;
}

/** Back-compat score used by Predict. Dormant / tiny accounts score 0. */
export function churnScore(row: ChurnInput, tenant?: ChurnTenantContext | null) {
  return classifyChurnAccount(row, tenant).score;
}

export function rankChurnAccounts(
  rows: ChurnAccountInput[],
  tenant?: ChurnTenantContext | null
): ClassifiedChurnAccount[] {
  const out: ClassifiedChurnAccount[] = [];
  for (let i = 0; i < rows.length; i++) {
    const classified = classifyChurnAccount(rows[i], tenant);
    if (classified.bucket === "ignore") continue;
    out.push(classified);
  }
  out.sort(function (a, b) {
    if (a.bucket !== b.bucket) return a.bucket === "emerging" ? -1 : 1;
    if (b.exposure !== a.exposure) return b.exposure - a.exposure;
    if (b.score !== a.score) return b.score - a.score;
    const aKey = String((a.input && a.input.cust) || (a.input && a.input.name) || "");
    const bKey = String((b.input && b.input.cust) || (b.input && b.input.name) || "");
    return aKey < bKey ? -1 : 1;
  });
  return out.slice(0, PREDICT_ITEM_LIMIT);
}

export type ChurnHighlightCopy = {
  title: string;
  forecast: string;
  action: string;
  typeLabel: string;
};

export function churnHighlightCopy(classified: ClassifiedChurnAccount, name: string): ChurnHighlightCopy {
  const row = classified.input;
  const days = Math.max(0, Number(row.daysSinceLast) || 0);
  if (classified.bucket === "winback") {
    return {
      title: "Forecast win-back · " + name,
      forecast:
        name +
        " has had no meaningful invoicing for " +
        String(days) +
        " days and is a win-back candidate, not emerging churn.",
      action: CHURN_WINBACK_ACTION,
      typeLabel: "Win-back (lost accounts)",
    };
  }
  return {
    title: "Forecast churn risk · " + name,
    forecast:
      name +
      " looks like emerging churn — last 90 days " +
      money(Number(row.last90Sales) || 0) +
      " versus a " +
      money(classified.recentBaseline || classified.baseline) +
      " prior baseline.",
    action: CHURN_EMERGING_ACTION,
    typeLabel: "Churn / at-risk customers",
  };
}

export function tenantContextFromRows(
  rows: Array<{ tenant_lytd?: unknown; tenant_prior90?: unknown }>
): ChurnTenantContext {
  const first = rows && rows[0];
  return {
    tenantLytd: num(first && first.tenant_lytd),
    tenantPrior90: num(first && first.tenant_prior90),
  };
}
