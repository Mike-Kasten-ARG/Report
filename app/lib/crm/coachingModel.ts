/**
 * Ask Mike CRM manager coaching — client-safe metrics.
 * Conversion, coverage, stale, follow-up compliance, and salesperson leaderboard
 * from existing crm_opportunities + crm_activities + Today follow-ups.
 * No quota/target table. Persistence lives in coachingLoad.ts.
 */

import {
  canViewCrmManagerExceptions,
  crmScopeSeesAll,
  salesmanKeysMatch,
  type CrmBookScope,
} from "../auth/crmRoles";
import {
  classifyCrmTodayDue,
  CRM_TODAY_TZ,
  crmLocalIsoDate,
  type CrmTodayDueFilter,
  type CrmTodayItem,
} from "./activitiesMvpModel";
import type { CrmSalespersonException } from "./inactivityExceptionsModel";
import { formatCrmMoney, isOpenOpportunityStage, parseDateField, textField } from "./opportunityModel";
import { opportunityWonOn } from "./opportunityWinDate";
import {
  buildOpenOpportunitiesDash,
  formatPct,
  type DashCountAmount,
  type OpenOpportunitiesDash,
} from "./opportunitiesDash";
import { CRM_OPPORTUNITIES_DASH_HREF, crmOpportunityHref } from "./opportunityRoutes";
import {
  buildRepIdentityIndex,
  coachingRepIdentitySeeds,
  resolveRepIdentity,
  rollupCoverageByOwner,
  type CrmRepIdentitySeed,
} from "./salespersonIdentity";
import { DEFAULT_STALE_DAYS, type CrmStaleOpportunity } from "./stalePipeline";

export const CRM_COACHING_HREF = "/crm/coaching";
export const CRM_COACHING_API = "/api/crm/coaching";
export const CRM_COACHING_STALE_DAYS = DEFAULT_STALE_DAYS;

/** Same gate as manager inactivity — manager + master, not login-isMaster alone. */
export function canViewCrmCoaching(scope?: Pick<CrmBookScope, "role"> | null): boolean {
  return canViewCrmManagerExceptions(scope);
}

export type CrmCoachingOpportunity = CrmStaleOpportunity & {
  pastNextAction: boolean;
  needsAttention: boolean;
};

export type CrmCoachingFollowUp = {
  id: string;
  opportunityId: string;
  owner: string;
  due: CrmTodayDueFilter;
  followUpAt: string;
  href: string;
  label: string;
  body: string;
  name: string;
};

export type CrmCoachingSalesperson = {
  owner: string;
  username: string;
  slsman: string[];
  openCount: number;
  openAmount: number;
  weighted: number;
  wonMtdCount: number;
  wonMtdAmount: number;
  lostMtdCount: number;
  lostMtdAmount: number;
  wonCount: number;
  lostCount: number;
  winRatePct: number | null;
  staleCount: number;
  pastNextActionCount: number;
  overdueFollowUps: number;
  onTimeFollowUps: number;
  followUpCompliancePct: number | null;
};

export type CrmCoachingEmptyCopy = {
  title: string;
  body: string;
};

export type CrmCoachingPayload = {
  asOf: string;
  month: string;
  timezone: typeof CRM_TODAY_TZ;
  staleDays: number;
  scopeMode: "all" | "team" | "own";
  hasTargets: false;
  conversion: OpenOpportunitiesDash["conversion"] & {
    wonMtd: DashCountAmount;
    lostMtd: DashCountAmount;
    funnel: {
      lead: DashCountAmount;
      quote: DashCountAmount;
      won: DashCountAmount;
    };
  };
  coverage: {
    hasTargets: false;
    note: string;
    open: DashCountAmount;
    weighted: number;
    byStage: OpenOpportunitiesDash["openByStage"];
    byOwner: OpenOpportunitiesDash["byOwner"];
  };
  stale: {
    days: number;
    idleCount: number;
    pastNextActionCount: number;
    needsAttentionCount: number;
    opportunities: Array<{
      id: string;
      name: string;
      accountName: string;
      owner: string;
      stage: string;
      amount: number | null;
      href: string;
      stale: boolean;
      pastNextAction: boolean;
      idleDays: number | null;
      lastActivityAt: string;
      nextAction: string;
      nextActionDue: string;
    }>;
  };
  followUps: {
    overdue: number;
    dueToday: number;
    upcoming: number;
    onTime: number;
    total: number;
    compliancePct: number | null;
    items: CrmCoachingFollowUp[];
  };
  salespeople: CrmCoachingSalesperson[];
  identityNote: string;
  empty: boolean;
  emptyCopy: CrmCoachingEmptyCopy | null;
};

function money(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return value;
}

function pct(part: number, whole: number): number | null {
  if (!whole) return null;
  return Math.round((part / whole) * 1000) / 10;
}

function yearMonth(asOf: string): string {
  return String(asOf || "").slice(0, 7);
}

function inMonth(value: string, month: string): boolean {
  const key = parseDateField(value);
  return key.length >= 7 && key.slice(0, 7) === month;
}

function lostOnDate(opp: { closeDate?: string; updatedAt?: string; createdAt?: string }): string {
  if (parseDateField(opp.closeDate || "")) return parseDateField(opp.closeDate || "");
  if (parseDateField(opp.updatedAt || "")) return parseDateField(opp.updatedAt || "");
  return parseDateField(opp.createdAt || "");
}

export function formatCoachingPct(value: number | null | undefined): string {
  return formatPct(value);
}

export function coachingCoverageNote(): string {
  return "No quota or capacity table in Ask Mike CRM. Coverage is open pipeline $ by stage and owner on this book.";
}

export function coachingEmptyCopy(kind: "no-book" | "empty-book"): CrmCoachingEmptyCopy {
  if (kind === "no-book") {
    return {
      title: "Managers coach the book here",
      body: "Conversion, coverage, stale deals, follow-up compliance, and the team leaderboard are for managers and masters. Salespeople stay on Today and the pipeline.",
    };
  }
  return {
    title: "No coaching signal on this book yet",
    body: "When the team has open opportunities or follow-ups, conversion, coverage, stale deals, and the leaderboard land here.",
  };
}

export function pastNextAction(opts: { nextActionDue?: string | null; stage?: string | null; asOf?: string | null }): boolean {
  const stage = textField(opts.stage);
  if (stage && !isOpenOpportunityStage(stage)) return false;
  const due = parseDateField(opts.nextActionDue || "");
  if (!due) return false;
  const today = textField(opts.asOf) || crmLocalIsoDate();
  return due < today;
}

export function salespersonInManagerBook(
  person: Pick<CrmSalespersonException, "slsman">,
  scope?: Pick<CrmBookScope, "role" | "salesmanKeys" | "customerNums"> | null
): boolean {
  if (crmScopeSeesAll(scope as CrmBookScope)) return true;
  const keys = scope && scope.salesmanKeys;
  if (keys == null) return true;
  if (!keys.length) return false;
  const codes = Array.isArray(person.slsman) ? person.slsman : [];
  for (let i = 0; i < codes.length; i++) {
    if (salesmanKeysMatch(codes[i], keys)) return true;
  }
  return false;
}

export function salespeopleInManagerBook(
  people: CrmSalespersonException[] | null | undefined,
  scope?: Pick<CrmBookScope, "role" | "salesmanKeys" | "customerNums"> | null
): CrmSalespersonException[] {
  const list = Array.isArray(people) ? people : [];
  const out: CrmSalespersonException[] = [];
  for (let i = 0; i < list.length; i++) {
    if (salespersonInManagerBook(list[i], scope)) out.push(list[i]);
  }
  return out;
}

export function followUpCompliance(items: Array<{ due?: CrmTodayDueFilter | null }>): {
  overdue: number;
  dueToday: number;
  upcoming: number;
  onTime: number;
  total: number;
  compliancePct: number | null;
} {
  const list = Array.isArray(items) ? items : [];
  let overdue = 0;
  let dueToday = 0;
  let upcoming = 0;
  for (let i = 0; i < list.length; i++) {
    const due = list[i].due;
    if (due === "overdue") overdue += 1;
    else if (due === "upcoming") upcoming += 1;
    else dueToday += 1;
  }
  const onTime = dueToday + upcoming;
  const total = overdue + onTime;
  return {
    overdue: overdue,
    dueToday: dueToday,
    upcoming: upcoming,
    onTime: onTime,
    total: total,
    compliancePct: pct(onTime, total),
  };
}

function ownerKey(value: unknown): string {
  return textField(value) || "Unassigned";
}

function emptyPerson(owner: string, mapped?: { username?: string; slsman?: string[] }): CrmCoachingSalesperson {
  return {
    owner: owner,
    username: mapped && mapped.username ? mapped.username : owner,
    slsman: mapped && mapped.slsman ? mapped.slsman.slice() : owner === "Unassigned" ? [] : [owner],
    openCount: 0,
    openAmount: 0,
    weighted: 0,
    wonMtdCount: 0,
    wonMtdAmount: 0,
    lostMtdCount: 0,
    lostMtdAmount: 0,
    wonCount: 0,
    lostCount: 0,
    winRatePct: null,
    staleCount: 0,
    pastNextActionCount: 0,
    overdueFollowUps: 0,
    onTimeFollowUps: 0,
    followUpCompliancePct: null,
  };
}

function markOpportunities(
  opportunities: CrmStaleOpportunity[],
  asOf: string
): CrmCoachingOpportunity[] {
  const out: CrmCoachingOpportunity[] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const row = opportunities[i];
    const past = pastNextAction({ nextActionDue: row.nextActionDue, stage: row.stage, asOf: asOf });
    const stale = !!row.stale && isOpenOpportunityStage(row.stage);
    out.push({
      ...row,
      pastNextAction: past,
      needsAttention: stale || past,
    });
  }
  return out;
}

function mapFollowUps(
  items: CrmTodayItem[],
  ownerByOpp: Record<string, string>,
  asOf: string,
  resolveOwner?: (value: unknown) => string
): CrmCoachingFollowUp[] {
  const out: CrmCoachingFollowUp[] = [];
  const fallback = resolveOwner || ownerKey;
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const opportunityId = textField(row.opportunityId);
    const due = row.due || classifyCrmTodayDue(row.followUpAt, asOf);
    out.push({
      id: textField(row.id),
      opportunityId: opportunityId,
      owner: ownerByOpp[opportunityId] || fallback(row.createdBy),
      due: due,
      followUpAt: textField(row.followUpAt),
      href: textField(row.href) || (opportunityId ? crmOpportunityHref(opportunityId) : ""),
      label: textField(row.label) || "Follow-up",
      body: textField(row.body),
      name: textField(row.opportunityName || row.accountName || row.name || row.title),
    });
  }
  return out;
}

function attentionRows(opportunities: CrmCoachingOpportunity[]) {
  const out: CrmCoachingPayload["stale"]["opportunities"] = [];
  for (let i = 0; i < opportunities.length; i++) {
    const row = opportunities[i];
    if (!row.needsAttention) continue;
    out.push({
      id: row.id,
      name: row.name,
      accountName: row.accountName,
      owner: ownerKey(row.owner),
      stage: row.stage,
      amount: row.amount,
      href: crmOpportunityHref(row.id),
      stale: !!row.stale,
      pastNextAction: row.pastNextAction,
      idleDays: row.idleDays,
      lastActivityAt: row.lastActivityAt,
      nextAction: row.nextAction,
      nextActionDue: row.nextActionDue,
    });
  }
  out.sort(function (a, b) {
    const left = a.idleDays == null ? -1 : a.idleDays;
    const right = b.idleDays == null ? -1 : b.idleDays;
    if (right !== left) return right - left;
    return a.name.localeCompare(b.name);
  });
  return out;
}

export function coachingIdentityNote(): string {
  return "Leaderboard and coverage roll aliases (same crm_user_salesman user, plus seeded yb / CT / H on tenant yb) to one canonical rep.";
}

export function buildCrmCoaching(opts: {
  opportunities?: CrmStaleOpportunity[] | null;
  followUps?: CrmTodayItem[] | null;
  salespeople?: CrmSalespersonException[] | null;
  scope?: Pick<CrmBookScope, "role" | "salesmanKeys" | "customerNums"> | null;
  staleDays?: number;
  asOf?: string | null;
  now?: Date;
  tenantCompanyTag?: string | null;
  identitySeeds?: CrmRepIdentitySeed[] | null;
}): CrmCoachingPayload {
  const asOf = textField(opts.asOf) || crmLocalIsoDate(opts.now);
  const now = opts.now || (asOf ? new Date(asOf + "T16:00:00.000Z") : new Date());
  const opportunities = markOpportunities(Array.isArray(opts.opportunities) ? opts.opportunities : [], asOf);
  const dash = buildOpenOpportunitiesDash(opportunities, now);
  const month = dash.month || yearMonth(asOf);
  let wonAmount = 0;
  for (let i = 0; i < opportunities.length; i++) {
    if (opportunities[i].stage === "Won") wonAmount += money(opportunities[i].amount);
  }
  const salespeople = salespeopleInManagerBook(opts.salespeople, opts.scope);
  const identity = buildRepIdentityIndex({
    salespeople: salespeople,
    seeds: Array.isArray(opts.identitySeeds)
      ? opts.identitySeeds
      : coachingRepIdentitySeeds(opts.tenantCompanyTag),
  });
  const ownerByOpp: Record<string, string> = {};
  for (let i = 0; i < opportunities.length; i++) {
    if (opportunities[i].id) {
      ownerByOpp[opportunities[i].id] = resolveRepIdentity(identity, opportunities[i].owner).owner;
    }
  }
  const followUps = mapFollowUps(Array.isArray(opts.followUps) ? opts.followUps : [], ownerByOpp, asOf, function (value) {
    return resolveRepIdentity(identity, value).owner;
  });
  const compliance = followUpCompliance(followUps);
  const attention = attentionRows(opportunities);
  let idleCount = 0;
  let pastCount = 0;
  for (let i = 0; i < opportunities.length; i++) {
    if (opportunities[i].stale && isOpenOpportunityStage(opportunities[i].stage)) idleCount += 1;
    if (opportunities[i].pastNextAction) pastCount += 1;
  }

  const people: Record<string, CrmCoachingSalesperson> = {};
  function person(owner: string): CrmCoachingSalesperson {
    const ident = resolveRepIdentity(identity, owner);
    if (!people[ident.key]) {
      people[ident.key] = emptyPerson(ident.owner, ident);
    }
    return people[ident.key];
  }

  for (let i = 0; i < salespeople.length; i++) {
    const ident = resolveRepIdentity(identity, salespeople[i].userId || salespeople[i].username);
    const row = person(ident.owner);
    row.username = ident.username || salespeople[i].username;
    row.slsman = ident.slsman.slice();
    row.owner = ident.owner;
  }

  const coverageByOwner = rollupCoverageByOwner(dash.byOwner, identity);
  for (let i = 0; i < coverageByOwner.length; i++) {
    const row = coverageByOwner[i];
    const who = person(row.owner);
    who.openCount = row.count;
    who.openAmount = row.amount;
    who.weighted = row.weighted;
  }

  for (let i = 0; i < opportunities.length; i++) {
    const opp = opportunities[i];
    const who = person(opp.owner);
    if (opp.stage === "Won") {
      who.wonCount += 1;
      if (inMonth(opportunityWonOn(opp), month)) {
        who.wonMtdCount += 1;
        who.wonMtdAmount += money(opp.amount);
      }
    }
    if (opp.stage === "Lost") {
      who.lostCount += 1;
      if (inMonth(lostOnDate(opp), month)) {
        who.lostMtdCount += 1;
        who.lostMtdAmount += money(opp.amount);
      }
    }
    if (opp.stale && isOpenOpportunityStage(opp.stage)) who.staleCount += 1;
    if (opp.pastNextAction) who.pastNextActionCount += 1;
  }

  for (let i = 0; i < followUps.length; i++) {
    const who = person(followUps[i].owner);
    if (followUps[i].due === "overdue") who.overdueFollowUps += 1;
    else who.onTimeFollowUps += 1;
  }

  const leaderboard: CrmCoachingSalesperson[] = [];
  const keys = Object.keys(people);
  for (let i = 0; i < keys.length; i++) {
    const row = people[keys[i]];
    row.winRatePct = pct(row.wonCount, row.wonCount + row.lostCount);
    row.followUpCompliancePct = pct(row.onTimeFollowUps, row.onTimeFollowUps + row.overdueFollowUps);
    const hasSignal =
      row.openCount ||
      row.wonCount ||
      row.lostCount ||
      row.staleCount ||
      row.pastNextActionCount ||
      row.overdueFollowUps ||
      row.onTimeFollowUps ||
      row.slsman.length;
    if (hasSignal) leaderboard.push(row);
  }
  leaderboard.sort(function (a, b) {
    if (b.wonMtdAmount !== a.wonMtdAmount) return b.wonMtdAmount - a.wonMtdAmount;
    if (b.openAmount !== a.openAmount) return b.openAmount - a.openAmount;
    return a.username.localeCompare(b.username);
  });

  const empty = !opportunities.length && !followUps.length && !leaderboard.length;
  const scopeMode = crmScopeSeesAll(opts.scope as CrmBookScope)
    ? "all"
    : opts.scope && opts.scope.role === "manager"
      ? "team"
      : "own";

  return {
    asOf: asOf,
    month: month,
    timezone: CRM_TODAY_TZ,
    staleDays: opts.staleDays != null && Number.isFinite(opts.staleDays) ? Number(opts.staleDays) : CRM_COACHING_STALE_DAYS,
    scopeMode: scopeMode,
    hasTargets: false,
    conversion: {
      leads: dash.conversion.leads,
      quoteReached: dash.conversion.quoteReached,
      won: dash.conversion.won,
      quoteOfLeadsPct: dash.conversion.quoteOfLeadsPct,
      wonOfLeadsPct: dash.conversion.wonOfLeadsPct,
      wonMtd: dash.wonMtd,
      lostMtd: dash.lostMtd,
      funnel: {
        lead: dash.openByStage.Lead,
        quote: dash.openByStage.Quote,
        won: { count: dash.conversion.won, amount: wonAmount },
      },
    },
    coverage: {
      hasTargets: false,
      note: coachingCoverageNote(),
      open: dash.totalOpen,
      weighted: dash.weightedPipeline.amount,
      byStage: dash.openByStage,
      byOwner: coverageByOwner,
    },
    stale: {
      days: opts.staleDays != null && Number.isFinite(opts.staleDays) ? Number(opts.staleDays) : CRM_COACHING_STALE_DAYS,
      idleCount: idleCount,
      pastNextActionCount: pastCount,
      needsAttentionCount: attention.length,
      opportunities: attention,
    },
    followUps: {
      overdue: compliance.overdue,
      dueToday: compliance.dueToday,
      upcoming: compliance.upcoming,
      onTime: compliance.onTime,
      total: compliance.total,
      compliancePct: compliance.compliancePct,
      items: followUps.filter(function (row) {
        return row.due === "overdue";
      }),
    },
    salespeople: leaderboard,
    identityNote: coachingIdentityNote(),
    empty: empty,
    emptyCopy: empty ? coachingEmptyCopy("empty-book") : null,
  };
}

export function compactCrmCoachingForAsk(data: CrmCoachingPayload) {
  const team: Array<{
    owner: string;
    username: string;
    openAmount: number;
    wonMtdAmount: number;
    winRatePct: number | null;
    staleCount: number;
    overdueFollowUps: number;
  }> = [];
  for (let i = 0; i < data.salespeople.length && team.length < 8; i++) {
    const row = data.salespeople[i];
    team.push({
      owner: row.owner,
      username: row.username,
      openAmount: row.openAmount,
      wonMtdAmount: row.wonMtdAmount,
      winRatePct: row.winRatePct,
      staleCount: row.staleCount,
      overdueFollowUps: row.overdueFollowUps,
    });
  }
  const stale: Array<{ id: string; name: string; owner: string; href: string }> = [];
  for (let i = 0; i < data.stale.opportunities.length && stale.length < 8; i++) {
    const row = data.stale.opportunities[i];
    stale.push({ id: row.id, name: row.name, owner: row.owner, href: row.href });
  }
  return {
    asOf: data.asOf,
    href: CRM_COACHING_HREF,
    conversion: {
      quoteOfLeadsPct: data.conversion.quoteOfLeadsPct,
      wonOfLeadsPct: data.conversion.wonOfLeadsPct,
      leads: data.conversion.leads,
      quoteReached: data.conversion.quoteReached,
      won: data.conversion.won,
      wonMtd: data.conversion.wonMtd,
    },
    coverage: {
      hasTargets: false,
      openAmount: data.coverage.open.amount,
      weighted: data.coverage.weighted,
      note: data.coverage.note,
    },
    stale: {
      idleCount: data.stale.idleCount,
      pastNextActionCount: data.stale.pastNextActionCount,
      needsAttentionCount: data.stale.needsAttentionCount,
      top: stale,
    },
    followUps: {
      overdue: data.followUps.overdue,
      onTime: data.followUps.onTime,
      compliancePct: data.followUps.compliancePct,
    },
    salespeople: team,
    identityNote: data.identityNote,
    dashHref: CRM_OPPORTUNITIES_DASH_HREF,
  };
}

export function formatCoachingMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return formatCrmMoney(value);
}

export { canViewCrmManagerExceptions as canViewCrmCoachingGate };
