import { formatMoney, toFiniteNumber } from "../format/display";

export const CRM_OPPORTUNITY_STAGES = ["Lead", "Quote", "Won", "Lost"] as const;
export type CrmOpportunityStage = (typeof CRM_OPPORTUNITY_STAGES)[number];
export const CRM_OPEN_OPPORTUNITY_STAGES = ["Lead", "Quote"] as const;
export type CrmOpenOpportunityStage = (typeof CRM_OPEN_OPPORTUNITY_STAGES)[number];

/** Retired stage. Existing rows migrate to Quote. */
export const CRM_RETIRED_QUALIFIED_STAGE = "Qualified";

const STAGE_SET: Record<string, CrmOpportunityStage> = {
  lead: "Lead",
  new: "Lead",
  open: "Lead",
  qualified: "Quote",
  qualify: "Quote",
  quote: "Quote",
  quoted: "Quote",
  quoting: "Quote",
  proposal: "Quote",
  quotation: "Quote",
  won: "Won",
  "closed won": "Won",
  closed_won: "Won",
  closedwon: "Won",
  lost: "Lost",
  "closed lost": "Lost",
  closed_lost: "Lost",
  closedlost: "Lost",
};

export type CrmOpportunity = {
  id: string;
  nteCustomerId: string;
  /** Inform cust_num alias. Used for account-key match; never a name search. */
  informCustomerId?: string;
  accountNumber?: string;
  accountName: string;
  accountHref: string | null;
  contactId: string;
  name: string;
  stage: CrmOpportunityStage;
  stageRaw: string;
  amount: number | null;
  closeDate: string;
  probability: number | null;
  owner: string;
  notes: string;
  lostReason: string;
  nextAction: string;
  nextActionDue: string;
  quoteCount: number;
  createdAt: string;
  updatedAt: string;
  /** Actual win date from opportunity.won audit or a probed won/closed column. */
  wonAt?: string;
  /** Probed actual_close_date. Used only when no opportunity.won event exists. */
  actualCloseDate?: string;
};

export type CrmQuoteDollars = {
  ordVal: number | null;
  mdseTot: number | null;
  costTot: number | null;
  gp: number | null;
  taxAmt: number | null;
  freight: number | null;
  miscChargeAmt: number | null;
};

export type CrmQuote = {
  id: string;
  opportunityId: string;
  nteCustomerId: string;
  accountName: string;
  accountHref: string | null;
  opportunityName: string;
  opportunityHref: string;
  quoteNumber: string;
  name: string;
  amount: number | null;
  status: string;
  validUntil: string;
  notes: string;
  createdAt: string;
  href?: string;
  custNum?: string;
  salesman?: string;
  quoteDate?: string;
  allStatus?: string;
  converted?: boolean;
  soOrderNum?: string;
  soHref?: string | null;
  convertedEntryDate?: string;
  soAmount?: number | null;
  daysToConvert?: number | null;
  dollars?: CrmQuoteDollars;
  sourceTable?: string;
};

export type OpportunityPipeline = {
  stages: CrmOpportunityStage[];
  opportunities: CrmOpportunity[];
  byStage: Record<CrmOpportunityStage, CrmOpportunity[]>;
  totals: { count: number; amount: number };
};

export function textField(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value == null ? "" : value).trim();
}

const ISO_UTC_MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;

/** Neon DATE columns arrive as a JS Date at exact UTC midnight. */
export function isUtcMidnightDate(value: unknown): boolean {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return false;
  return (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  );
}

/**
 * DATE columns only (actual_close_date, close_date / expected_close_date).
 * DATE / JS Date at UTC midnight → YYYY-MM-DD (do not NY-shift).
 * YYYY-MM-DD stays as written. timestamptz / ISO with a time stays full
 * so America/New_York conversion still applies. Do not use on won_at.
 */
export function asCrmDateColumn(value: unknown): string {
  if (value == null || value === "") return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    if (isUtcMidnightDate(value)) return value.toISOString().slice(0, 10);
    return value.toISOString();
  }
  const raw = String(value).trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const midnight = raw.match(ISO_UTC_MIDNIGHT);
  if (midnight) return midnight[1];
  return raw;
}

export function parseAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = textField(value).replace(/[$,]/g, "");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseProbability(value: unknown): number | null {
  const n = parseAmount(value);
  if (n == null) return null;
  if (n > 1 && n <= 100) return n;
  if (n >= 0 && n <= 1) return n * 100;
  return n;
}

export function parseDateField(value: unknown): string {
  const raw = textField(value);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return raw;
  return new Date(ms).toISOString().slice(0, 10);
}

export function isCrmOpportunityStage(value: unknown): value is CrmOpportunityStage {
  return CRM_OPPORTUNITY_STAGES.indexOf(value as CrmOpportunityStage) >= 0;
}

export function parseOpportunityStage(value: unknown): CrmOpportunityStage {
  const raw = textField(value);
  if (!raw) return "Lead";
  if (isCrmOpportunityStage(raw)) return raw;
  const hit = STAGE_SET[raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")];
  if (hit) return hit;
  const compact = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (compact === "closedwon") return "Won";
  if (compact === "closedlost") return "Lost";
  if (compact === "qualified" || compact === "qualify") return "Quote";
  return "Lead";
}

export function isOpenOpportunityStage(value: unknown): value is CrmOpenOpportunityStage {
  return CRM_OPEN_OPPORTUNITY_STAGES.indexOf(value as CrmOpenOpportunityStage) >= 0;
}

export function isRetiredQualifiedStage(value: unknown): boolean {
  const raw = textField(value).toLowerCase().replace(/[^a-z]/g, "");
  return raw === "qualified" || raw === "qualify";
}

export function unknownStageLabel(value: unknown): string {
  const raw = textField(value);
  if (!raw) return "Lead";
  const canonical = parseOpportunityStage(raw);
  if (isCrmOpportunityStage(raw) || STAGE_SET[raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")]) {
    return canonical;
  }
  return raw;
}

export function emptyStageBuckets(): Record<CrmOpportunityStage, CrmOpportunity[]> {
  return {
    Lead: [],
    Quote: [],
    Won: [],
    Lost: [],
  };
}

export function groupOpportunitiesByStage(opportunities: CrmOpportunity[]): Record<CrmOpportunityStage, CrmOpportunity[]> {
  const byStage = emptyStageBuckets();
  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    byStage[opp.stage].push(opp);
  }
  return byStage;
}

export function pipelineTotals(opportunities: CrmOpportunity[]): { count: number; amount: number } {
  let amount = 0;
  for (let i = 0; i < opportunities.length; i++) {
    const value = opportunities[i].amount;
    if (value != null && Number.isFinite(value)) amount += value;
  }
  return { count: opportunities.length, amount: amount };
}

export function buildOpportunityPipeline(opportunities: CrmOpportunity[]): OpportunityPipeline {
  return {
    stages: CRM_OPPORTUNITY_STAGES.slice(),
    opportunities: opportunities,
    byStage: groupOpportunitiesByStage(opportunities),
    totals: pipelineTotals(opportunities),
  };
}

export function opportunityMatchesQuery(
  row: Pick<CrmOpportunity, "name" | "accountName" | "nteCustomerId" | "owner" | "stageRaw">,
  q?: string | null
): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    row.name.toLowerCase().indexOf(needle) >= 0 ||
    row.accountName.toLowerCase().indexOf(needle) >= 0 ||
    row.nteCustomerId.toLowerCase().indexOf(needle) >= 0 ||
    row.owner.toLowerCase().indexOf(needle) >= 0 ||
    row.stageRaw.toLowerCase().indexOf(needle) >= 0
  );
}

export type OpportunityAccountKeyFields = {
  nteCustomerId?: string | null;
  informCustomerId?: string | null;
  accountNumber?: string | null;
};

function accountKeySet(keys?: string[] | null): Record<string, true> {
  const out: Record<string, true> = {};
  const list = Array.isArray(keys) ? keys : [];
  for (let i = 0; i < list.length; i++) {
    const key = textField(list[i]).toLowerCase();
    if (key) out[key] = true;
  }
  return out;
}

/** Customer-key match (UUID / Inform cust_num / account number). Not a name search. */
export function opportunityMatchesAccountKeys(
  row: OpportunityAccountKeyFields | null | undefined,
  keys?: string[] | null
): boolean {
  const set = accountKeySet(keys);
  if (!Object.keys(set).length) return true;
  if (!row) return false;
  const candidates = [row.nteCustomerId, row.informCustomerId, row.accountNumber];
  for (let i = 0; i < candidates.length; i++) {
    const key = textField(candidates[i]).toLowerCase();
    if (key && set[key]) return true;
  }
  return false;
}

export function filterOpportunitiesByAccountKeys<T extends OpportunityAccountKeyFields>(
  rows: T[] | null | undefined,
  keys?: string[] | null
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  if (!Object.keys(accountKeySet(keys)).length) return list.slice();
  return list.filter(function (row) {
    return opportunityMatchesAccountKeys(row, keys);
  });
}

export function quoteMatchesQuery(
  row: Pick<CrmQuote, "quoteNumber" | "name" | "accountName" | "opportunityName" | "status"> & {
    custNum?: string;
    soOrderNum?: string;
  },
  q?: string | null
): boolean {
  const needle = textField(q).toLowerCase();
  if (!needle) return true;
  return (
    row.quoteNumber.toLowerCase().indexOf(needle) >= 0 ||
    row.name.toLowerCase().indexOf(needle) >= 0 ||
    row.accountName.toLowerCase().indexOf(needle) >= 0 ||
    row.opportunityName.toLowerCase().indexOf(needle) >= 0 ||
    row.status.toLowerCase().indexOf(needle) >= 0 ||
    String(row.custNum || "")
      .toLowerCase()
      .indexOf(needle) >= 0 ||
    String(row.soOrderNum || "")
      .toLowerCase()
      .indexOf(needle) >= 0
  );
}

export function formatCrmMoney(value: number | null | undefined): string {
  const n = toFiniteNumber(value);
  if (n == null) return "—";
  return formatMoney(n, { digits: n % 1 === 0 ? 0 : 2, empty: "—" });
}

export function pickColumn(available: Set<string>, candidates: string[]): string | null {
  const lower = new Set<string>();
  const original: Record<string, string> = {};
  available.forEach(function (name) {
    const key = name.toLowerCase();
    lower.add(key);
    if (!original[key]) original[key] = name;
  });
  for (let i = 0; i < candidates.length; i++) {
    const key = candidates[i].toLowerCase();
    if (lower.has(key)) return original[key];
  }
  return null;
}

export function requireColumn(available: Set<string>, candidates: string[], label: string): string {
  const col = pickColumn(available, candidates);
  if (!col) {
    throw new Error("Missing " + label + " (tried " + candidates.join(", ") + ")");
  }
  return col;
}

export type CrmOpportunityWrite = {
  name: string;
  stage: CrmOpportunityStage;
  nteCustomerId: string;
  contactId: string;
  amount: number | null;
  closeDate: string;
  probability: number | null;
  owner: string;
  notes: string;
  lostReason: string;
  nextAction: string;
  nextActionDue: string;
};

export type CrmQuoteWrite = {
  opportunityId: string;
  quoteNumber: string;
  name: string;
  nteCustomerId: string;
  amount: number | null;
  status: string;
  validUntil: string;
  notes: string;
};

export type WriteParseError = { error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** LIVE Today + opp editor aliases: nextActionDue ↔ nextActionAt. */
export type CrmNextActionFields = {
  nextAction?: unknown;
  next_action?: unknown;
  nextActionDue?: unknown;
  next_action_due?: unknown;
  nextActionAt?: unknown;
  next_action_at?: unknown;
};

export function pickNextActionText(row: CrmNextActionFields | Record<string, unknown> | null | undefined): string {
  if (!row) return "";
  const rec = row as Record<string, unknown>;
  return textField(rec.nextAction != null ? rec.nextAction : rec.next_action);
}

export function pickNextActionDue(row: CrmNextActionFields | Record<string, unknown> | null | undefined): string {
  if (!row) return "";
  const rec = row as Record<string, unknown>;
  if (rec.nextActionDue != null && textField(rec.nextActionDue)) return parseDateField(rec.nextActionDue);
  if (rec.next_action_due != null && textField(rec.next_action_due)) return parseDateField(rec.next_action_due);
  if (rec.nextActionAt != null && textField(rec.nextActionAt)) return parseDateField(rec.nextActionAt);
  if (rec.next_action_at != null && textField(rec.next_action_at)) return parseDateField(rec.next_action_at);
  return "";
}

export function mapOpportunityPatchField(key: string): string {
  if (key === "nte_customer_id") return "nteCustomerId";
  if (key === "contact_id") return "contactId";
  if (key === "close_date") return "closeDate";
  if (key === "lost_reason") return "lostReason";
  if (key === "next_action") return "nextAction";
  if (key === "next_action_due" || key === "next_action_at" || key === "nextActionAt") return "nextActionDue";
  return key;
}

export function opportunityPatchFields(body: Record<string, unknown>): string[] {
  const keys = Object.keys(body);
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) {
    const mapped = mapOpportunityPatchField(keys[i]);
    if (!seen[mapped]) {
      seen[mapped] = true;
      out.push(mapped);
    }
  }
  return out;
}

export function parseOpportunityWrite(
  body: unknown,
  opts?: { requireName?: boolean }
): CrmOpportunityWrite | WriteParseError {
  const row = asRecord(body);
  if (!row) return { error: "Invalid body" };
  const name = textField(row.name);
  const requireName = !opts || opts.requireName !== false;
  if (requireName && !name) return { error: "name is required" };
  if (row.stage != null && String(row.stage).trim() && !isCrmOpportunityStage(parseOpportunityStage(row.stage))) {
    return { error: "Invalid stage" };
  }
  return {
    name: name,
    stage: parseOpportunityStage(row.stage),
    nteCustomerId: textField(row.nteCustomerId != null ? row.nteCustomerId : row.nte_customer_id),
    contactId: textField(row.contactId != null ? row.contactId : row.contact_id),
    amount: Object.prototype.hasOwnProperty.call(row, "amount") ? parseAmount(row.amount) : null,
    closeDate: parseDateField(row.closeDate != null ? row.closeDate : row.close_date),
    probability: Object.prototype.hasOwnProperty.call(row, "probability") ? parseProbability(row.probability) : null,
    owner: textField(row.owner),
    notes: textField(row.notes),
    lostReason: textField(row.lostReason != null ? row.lostReason : row.lost_reason),
    nextAction: pickNextActionText(row),
    nextActionDue: pickNextActionDue(row),
  };
}

export function requireNextActionForStage(stage: unknown): boolean {
  const raw = textField(stage).toLowerCase();
  return raw === "quote" || raw === "won" || raw === "lost";
}

export function hasRequiredNextAction(opts: CrmNextActionFields): boolean {
  return Boolean(pickNextActionText(opts) && pickNextActionDue(opts));
}

/** Quote / Won / Lost require next_action + due (nextActionDue or nextActionAt) before the stage change. */
export function requireStageChangeNextAction(opts: {
  from?: unknown;
  to: unknown;
} & CrmNextActionFields): string {
  if (!requireNextActionForStage(opts.to)) return "";
  if (textField(opts.from).toLowerCase() === textField(opts.to).toLowerCase()) return "";
  if (!pickNextActionText(opts)) {
    return "Next action is required before moving to Quote, Won, or Lost.";
  }
  if (!pickNextActionDue(opts)) {
    return "Next action due date is required before moving to Quote, Won, or Lost.";
  }
  return "";
}

export function isWriteParseError(value: unknown): value is WriteParseError {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value as object);
  return keys.length === 1 && keys[0] === "error" && typeof (value as { error: unknown }).error === "string";
}

export function parseQuoteWrite(body: unknown, opts?: { requireOpportunity?: boolean }): CrmQuoteWrite | WriteParseError {
  const row = asRecord(body);
  if (!row) return { error: "Invalid body" };
  const opportunityId = textField(row.opportunityId != null ? row.opportunityId : row.opportunity_id);
  const requireOpportunity = !opts || opts.requireOpportunity !== false;
  if (requireOpportunity && !opportunityId) return { error: "opportunityId is required" };
  return {
    opportunityId: opportunityId,
    quoteNumber: textField(row.quoteNumber != null ? row.quoteNumber : row.quote_number),
    name: textField(row.name),
    nteCustomerId: textField(row.nteCustomerId != null ? row.nteCustomerId : row.nte_customer_id),
    amount: Object.prototype.hasOwnProperty.call(row, "amount") ? parseAmount(row.amount) : null,
    status: textField(row.status) || "Open",
    validUntil: parseDateField(row.validUntil != null ? row.validUntil : row.valid_until),
    notes: textField(row.notes),
  };
}
