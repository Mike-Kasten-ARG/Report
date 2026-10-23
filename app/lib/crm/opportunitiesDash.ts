import type { CrmOpportunity, CrmOpenOpportunityStage } from "./opportunityModel";
import { CRM_OPEN_OPPORTUNITY_STAGES, isOpenOpportunityStage, parseDateField, textField } from "./opportunityModel";

/** Default weighted-pipeline mix after Qualified was retired. */
export const DEFAULT_OPEN_STAGE_WEIGHTS: Record<CrmOpenOpportunityStage, number> = {
  Lead: 20,
  Quote: 70,
};

export const CRM_AGING_BUCKETS = [
  { id: "overdue", label: "Overdue" },
  { id: "d0_30", label: "0–30 days" },
  { id: "d31_60", label: "31–60 days" },
  { id: "d61_90", label: "61–90 days" },
  { id: "d90_plus", label: "90+ days" },
  { id: "unknown", label: "No date" },
] as const;

export type CrmAgingBucketId = (typeof CRM_AGING_BUCKETS)[number]["id"];

export type DashCountAmount = { count: number; amount: number };

export type OpenOpportunitiesDash = {
  asOf: string;
  month: string;
  weights: Record<CrmOpenOpportunityStage, number>;
  openByStage: Record<CrmOpenOpportunityStage, DashCountAmount>;
  totalOpen: DashCountAmount;
  weightedPipeline: { amount: number; usedRowProbability: number; usedStageDefault: number };
  wonMtd: DashCountAmount;
  lostMtd: DashCountAmount;
  conversion: {
    leads: number;
    quoteReached: number;
    won: number;
    quoteOfLeadsPct: number | null;
    wonOfLeadsPct: number | null;
  };
  aging: Array<{ id: CrmAgingBucketId; label: string; count: number; amount: number }>;
  byOwner: Array<{ owner: string; count: number; amount: number; weighted: number }>;
  openOpportunities: CrmOpportunity[];
};

function money(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return value;
}

function ymd(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function yearMonth(value: Date): string {
  return value.toISOString().slice(0, 7);
}

function dateKey(value: string): string {
  return parseDateField(value);
}

function daysBetween(fromYmd: string, toYmd: string): number | null {
  const start = Date.parse(fromYmd + "T00:00:00.000Z");
  const end = Date.parse(toYmd + "T00:00:00.000Z");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

function inMonth(value: string, month: string): boolean {
  const key = dateKey(value);
  return key.length >= 7 && key.slice(0, 7) === month;
}

function closedOnDate(opp: CrmOpportunity): string {
  if (dateKey(opp.closeDate)) return dateKey(opp.closeDate);
  if (dateKey(opp.updatedAt)) return dateKey(opp.updatedAt);
  return dateKey(opp.createdAt);
}

export function openStageWeight(
  opp: Pick<CrmOpportunity, "stage" | "probability">,
  weights: Record<CrmOpenOpportunityStage, number> = DEFAULT_OPEN_STAGE_WEIGHTS
): { weight: number; usedProbability: boolean } {
  if (!isOpenOpportunityStage(opp.stage)) return { weight: 0, usedProbability: false };
  if (opp.probability != null && Number.isFinite(opp.probability)) {
    return { weight: opp.probability, usedProbability: true };
  }
  return { weight: weights[opp.stage], usedProbability: false };
}

export function weightedAmount(
  opp: Pick<CrmOpportunity, "stage" | "probability" | "amount">,
  weights: Record<CrmOpenOpportunityStage, number> = DEFAULT_OPEN_STAGE_WEIGHTS
): number {
  return money(opp.amount) * (openStageWeight(opp, weights).weight / 100);
}

export function agingBucketId(opp: Pick<CrmOpportunity, "closeDate" | "createdAt">, today: string): CrmAgingBucketId {
  const close = dateKey(opp.closeDate);
  if (close) {
    const days = daysBetween(today, close);
    if (days == null) return "unknown";
    if (days < 0) return "overdue";
    if (days <= 30) return "d0_30";
    if (days <= 60) return "d31_60";
    if (days <= 90) return "d61_90";
    return "d90_plus";
  }
  const created = dateKey(opp.createdAt);
  if (!created) return "unknown";
  const age = daysBetween(created, today);
  if (age == null) return "unknown";
  if (age <= 30) return "d0_30";
  if (age <= 60) return "d31_60";
  if (age <= 90) return "d61_90";
  return "d90_plus";
}

function emptyCount(): DashCountAmount {
  return { count: 0, amount: 0 };
}

function addCount(target: DashCountAmount, amount: number) {
  target.count += 1;
  target.amount += amount;
}

function pct(part: number, whole: number): number | null {
  if (!whole) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export function emptyOpenOpportunitiesDash(now: Date = new Date()): OpenOpportunitiesDash {
  const aging = CRM_AGING_BUCKETS.map(function (bucket) {
    return { id: bucket.id, label: bucket.label, count: 0, amount: 0 };
  });
  return {
    asOf: ymd(now),
    month: yearMonth(now),
    weights: { Lead: DEFAULT_OPEN_STAGE_WEIGHTS.Lead, Quote: DEFAULT_OPEN_STAGE_WEIGHTS.Quote },
    openByStage: { Lead: emptyCount(), Quote: emptyCount() },
    totalOpen: emptyCount(),
    weightedPipeline: { amount: 0, usedRowProbability: 0, usedStageDefault: 0 },
    wonMtd: emptyCount(),
    lostMtd: emptyCount(),
    conversion: { leads: 0, quoteReached: 0, won: 0, quoteOfLeadsPct: null, wonOfLeadsPct: null },
    aging: aging,
    byOwner: [],
    openOpportunities: [],
  };
}

export function buildOpenOpportunitiesDash(
  opportunities: CrmOpportunity[],
  now: Date = new Date()
): OpenOpportunitiesDash {
  const dash = emptyOpenOpportunitiesDash(now);
  const today = dash.asOf;
  const month = dash.month;
  const agingById: Record<string, { id: CrmAgingBucketId; label: string; count: number; amount: number }> = {};
  for (let i = 0; i < dash.aging.length; i++) {
    agingById[dash.aging[i].id] = dash.aging[i];
  }
  const owners: Record<string, { owner: string; count: number; amount: number; weighted: number }> = {};
  const open: CrmOpportunity[] = [];

  dash.conversion.leads = opportunities.length;

  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    const amount = money(opp.amount);
    if (opp.stage === "Quote" || opp.stage === "Won") dash.conversion.quoteReached += 1;
    if (opp.stage === "Won") dash.conversion.won += 1;

    if (opp.stage === "Won" && inMonth(closedOnDate(opp), month)) addCount(dash.wonMtd, amount);
    if (opp.stage === "Lost" && inMonth(closedOnDate(opp), month)) addCount(dash.lostMtd, amount);

    if (!isOpenOpportunityStage(opp.stage)) continue;
    open.push(opp);
    addCount(dash.openByStage[opp.stage], amount);
    addCount(dash.totalOpen, amount);
    const weightInfo = openStageWeight(opp);
    dash.weightedPipeline.amount += amount * (weightInfo.weight / 100);
    if (weightInfo.usedProbability) dash.weightedPipeline.usedRowProbability += 1;
    else dash.weightedPipeline.usedStageDefault += 1;

    const bucket = agingById[agingBucketId(opp, today)];
    if (bucket) addCount(bucket, amount);

    const ownerName = textField(opp.owner) || "Unassigned";
    if (!owners[ownerName]) {
      owners[ownerName] = { owner: ownerName, count: 0, amount: 0, weighted: 0 };
    }
    owners[ownerName].count += 1;
    owners[ownerName].amount += amount;
    owners[ownerName].weighted += amount * (weightInfo.weight / 100);
  }

  dash.conversion.quoteOfLeadsPct = pct(dash.conversion.quoteReached, dash.conversion.leads);
  dash.conversion.wonOfLeadsPct = pct(dash.conversion.won, dash.conversion.leads);
  dash.weightedPipeline.amount = Math.round(dash.weightedPipeline.amount * 100) / 100;

  const ownerRows: Array<{ owner: string; count: number; amount: number; weighted: number }> = [];
  const keys = Object.keys(owners);
  for (let i = 0; i < keys.length; i++) ownerRows.push(owners[keys[i]]);
  ownerRows.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.owner.localeCompare(b.owner);
  });
  dash.byOwner = ownerRows;
  dash.openOpportunities = open;
  return dash;
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toFixed(1) + "%";
}

export function mergeOpenOpportunityRows(
  slices: Array<{ tenantLabel?: string; opportunities: CrmOpportunity[] }>,
  now?: Date
): OpenOpportunitiesDash {
  const rows: CrmOpportunity[] = [];
  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    const label = String(slice.tenantLabel || "").trim();
    const list = Array.isArray(slice.opportunities) ? slice.opportunities : [];
    for (let r = 0; r < list.length; r++) {
      rows.push(label ? tagOpportunityTenant(list[r], label) : list[r]);
    }
  }
  return buildOpenOpportunitiesDash(rows, now);
}

function tagOpportunityTenant(opp: CrmOpportunity, tenantLabel: string): CrmOpportunity {
  const owner = textField(opp.owner) || "Unassigned";
  const name = textField(opp.name) || opp.id;
  return Object.assign({}, opp, {
    owner: tenantLabel + " · " + owner,
    name: tenantLabel + " · " + name,
  });
}

export { CRM_OPEN_OPPORTUNITY_STAGES };
