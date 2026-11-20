/**
 * Sales desk for /crm. Pure view model over opportunities, notes, and prospects.
 * Calendar day is America/New_York, same clock as the rest of the business.
 */

import type { CrmActivityNote } from "./activityModel";
import { compareCrmActivityNotes, crmActivityNoteTypeLabel } from "./activityModel";
import { MOM_TIMEZONE, monthKeyFromParts, nyParts, type NyDateParts } from "../mom/clock";
import { weightedAmount } from "./opportunitiesDash";
import { opportunityWonMonth } from "./wonDate";
import {
  formatCrmMoney,
  isOpenOpportunityStage,
  parseDateField,
  textField,
  type CrmOpportunity,
  type CrmOpenOpportunityStage,
} from "./opportunityModel";
import { crmOpportunityHref } from "./opportunityRoutes";
import { CRM_PROSPECT_STATUS_OPEN, type CrmProspect } from "./prospectModel";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HOME_DEAL_LIMIT = 8;
const HOME_TOUCH_LIMIT = 6;

export type CrmHomeDealTone = "overdue" | "soon" | "later" | "undated";

export type CrmHomeStageMix = {
  stage: CrmOpenOpportunityStage;
  count: number;
  amountLabel: string;
  share: number;
};

export type CrmHomeDeal = {
  id: string;
  href: string;
  name: string;
  accountName: string;
  stage: CrmOpenOpportunityStage;
  amountLabel: string;
  whenLabel: string;
  tone: CrmHomeDealTone;
};

export type CrmHomeTouch = {
  id: string;
  href: string;
  typeLabel: string;
  title: string;
  meta: string;
};

export type CrmSalesHome = {
  dateLabel: string;
  greeting: string;
  tenantName: string;
  summary: string;
  openAmountLabel: string;
  openCountLabel: string;
  weightedAmountLabel: string;
  wonAmountLabel: string;
  wonCountLabel: string;
  monthLabel: string;
  pastDueCount: number;
  stageMix: CrmHomeStageMix[];
  deals: CrmHomeDeal[];
  openDealCount: number;
  touches: CrmHomeTouch[] | null;
  quotesConverted: number | null;
  quotesTotal: number | null;
  quotesConvertedLabel: string;
  quotesTotalLabel: string;
};

export type BuildCrmSalesHomeInput = {
  username?: string | null;
  tenantName?: string | null;
  opportunities: CrmOpportunity[];
  notes?: CrmActivityNote[] | null;
  prospects?: CrmProspect[] | null;
  prospectsTruncated?: boolean;
  now?: Date;
  quotesConverted?: number | null;
  quotesTotal?: number | null;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function ymdFromParts(parts: NyDateParts): string {
  return parts.year + "-" + pad2(parts.month) + "-" + pad2(parts.day);
}

function daysBetween(fromYmd: string, toYmd: string): number | null {
  const start = Date.parse(fromYmd + "T00:00:00.000Z");
  const end = Date.parse(toYmd + "T00:00:00.000Z");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

function nyHour(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MOM_TIMEZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = parts.filter(function (row) {
    return row.type === "hour";
  })[0];
  const hour = part ? parseInt(part.value, 10) : 0;
  if (!Number.isFinite(hour)) return 0;
  return ((hour % 24) + 24) % 24;
}

export function crmHomeDateLabel(now: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: MOM_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(now);
}

export function crmHomeGreeting(username: string | null | undefined, now: Date): string {
  const hour = nyHour(now);
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const name = displayName(username);
  return name ? hello + ", " + name : hello;
}

function displayName(username: string | null | undefined): string {
  const raw = textField(username);
  if (!raw) return "";
  const at = raw.indexOf("@");
  const local = at > 0 ? raw.slice(0, at) : raw;
  const words = local.replace(/[._-]+/g, " ").trim().split(/\s+/);
  const titled: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;
    titled.push(word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  }
  return titled.join(" ");
}

function shortDate(ymd: string, year: number): string {
  const parts = ymd.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d || m < 1 || m > 12) return ymd;
  const label = MONTHS[m - 1] + " " + d;
  if (y !== year) return label + ", " + y;
  return label;
}

function whenLabel(tone: CrmHomeDealTone, days: number | null, close: string, year: number): string {
  if (tone === "undated" || days == null) return "No close date";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days === -1) return "Due yesterday";
  if (days < 0) return Math.abs(days) + " days past due";
  if (days <= 30) return "Due in " + days + " days";
  return "Closes " + shortDate(close, year);
}

type RankedDeal = CrmHomeDeal & { rank: number; days: number };

function toneRank(tone: CrmHomeDealTone): number {
  if (tone === "overdue") return 0;
  if (tone === "soon") return 1;
  if (tone === "undated") return 2;
  return 3;
}

function countPhrase(n: number, singular: string, plural: string): string {
  return n + " " + (n === 1 ? singular : plural);
}

function summaryText(opts: {
  pastDue: number;
  soon: number;
  openCount: number;
  prospectCount: number | null;
  prospectsTruncated: boolean;
}): string {
  const lines: string[] = [];
  if (opts.pastDue > 0) {
    lines.push(
      countPhrase(opts.pastDue, "deal is", "deals are") + " past " + (opts.pastDue === 1 ? "its" : "their") + " close date."
    );
  } else if (opts.soon > 0) {
    lines.push(countPhrase(opts.soon, "deal closes", "deals close") + " in the next 30 days.");
  } else if (opts.openCount > 0) {
    lines.push("Nothing is past due. " + countPhrase(opts.openCount, "open deal", "open deals") + " in the pipeline.");
  } else {
    lines.push("The pipeline is clear.");
  }
  if (opts.prospectCount != null && opts.prospectCount > 0) {
    if (opts.prospectsTruncated) {
      lines.push("At least " + opts.prospectCount + " prospects are still waiting on an account.");
    } else {
      lines.push(countPhrase(opts.prospectCount, "prospect is", "prospects are") + " still waiting on an account.");
    }
  }
  return lines.join(" ");
}

function openProspectCount(prospects: CrmProspect[] | null | undefined): number | null {
  if (!prospects) return null;
  let count = 0;
  for (let i = 0; i < prospects.length; i++) {
    const status = textField(prospects[i].status).toLowerCase();
    if (!status || status === CRM_PROSPECT_STATUS_OPEN) count += 1;
  }
  return count;
}

function shareOf(part: number, whole: number): number {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

function relativeWhen(iso: string, now: Date): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const mins = Math.round((now.getTime() - ms) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + "m ago";
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 14) return days + "d ago";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: MOM_TIMEZONE,
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

function touchTitle(note: CrmActivityNote): string {
  const subject = textField(note.subject);
  if (subject) return subject;
  const line = textField(note.body).split("\n")[0];
  return line || crmActivityNoteTypeLabel(note.noteType);
}

function buildTouches(notes: CrmActivityNote[] | null | undefined, now: Date): CrmHomeTouch[] | null {
  if (!notes) return null;
  const ordered = notes.slice().sort(compareCrmActivityNotes);
  const touches: CrmHomeTouch[] = [];
  const cap = Math.min(ordered.length, HOME_TOUCH_LIMIT);
  for (let i = 0; i < cap; i++) {
    const note = ordered[i];
    const who = textField(note.createdBy);
    const when = relativeWhen(note.createdAt, now);
    const metaParts = [];
    if (who) metaParts.push(who);
    if (when) metaParts.push(when);
    touches.push({
      id: note.id || String(i),
      href: note.href || "/crm/activity",
      typeLabel: crmActivityNoteTypeLabel(note.noteType),
      title: touchTitle(note),
      meta: metaParts.join(" · "),
    });
  }
  return touches;
}

export function buildCrmSalesHome(input: BuildCrmSalesHomeInput): CrmSalesHome {
  const now = input.now || new Date();
  const parts = nyParts(now);
  const today = ymdFromParts(parts);
  const month = monthKeyFromParts(parts.year, parts.month);
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: MOM_TIMEZONE,
    month: "long",
  }).format(now);

  let openCount = 0;
  let openAmount = 0;
  let weighted = 0;
  let wonCount = 0;
  let wonAmount = 0;
  let pastDue = 0;
  let soon = 0;
  const stageAmount: Record<CrmOpenOpportunityStage, number> = { Lead: 0, Quote: 0 };
  const stageCount: Record<CrmOpenOpportunityStage, number> = { Lead: 0, Quote: 0 };
  const ranked: RankedDeal[] = [];

  for (let i = 0; i < input.opportunities.length; i++) {
    const opp = input.opportunities[i];
    const amount = opp.amount != null && Number.isFinite(opp.amount) ? opp.amount : 0;
    if (opp.stage === "Won" && opportunityWonMonth(opp) === month) {
      wonCount += 1;
      wonAmount += amount;
    }
    if (!isOpenOpportunityStage(opp.stage)) continue;
    openCount += 1;
    openAmount += amount;
    weighted += weightedAmount(opp);
    stageAmount[opp.stage] += amount;
    stageCount[opp.stage] += 1;

    const close = parseDateField(opp.closeDate);
    const delta = close ? daysBetween(today, close) : null;
    let tone: CrmHomeDealTone = "undated";
    if (delta == null) tone = "undated";
    else if (delta < 0) {
      tone = "overdue";
      pastDue += 1;
    } else if (delta <= 30) {
      tone = "soon";
      soon += 1;
    } else tone = "later";

    ranked.push({
      id: opp.id,
      href: crmOpportunityHref(opp.id),
      name: textField(opp.name) || "Untitled deal",
      accountName: textField(opp.accountName) || "No account",
      stage: opp.stage,
      amountLabel: formatCrmMoney(opp.amount),
      whenLabel: whenLabel(tone, delta, close, parts.year),
      tone: tone,
      rank: toneRank(tone),
      days: delta == null ? 0 : delta,
    });
  }

  ranked.sort(function (a, b) {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.tone === "overdue" && b.days !== a.days) return a.days - b.days;
    if (a.tone !== "undated" && a.days !== b.days) return a.days - b.days;
    return a.name.localeCompare(b.name);
  });

  const deals: CrmHomeDeal[] = [];
  const shown = Math.min(ranked.length, HOME_DEAL_LIMIT);
  for (let i = 0; i < shown; i++) {
    deals.push({
      id: ranked[i].id,
      href: ranked[i].href,
      name: ranked[i].name,
      accountName: ranked[i].accountName,
      stage: ranked[i].stage,
      amountLabel: ranked[i].amountLabel,
      whenLabel: ranked[i].whenLabel,
      tone: ranked[i].tone,
    });
  }

  const shareBasis = openAmount > 0 ? openAmount : openCount;
  const leadPart = openAmount > 0 ? stageAmount.Lead : stageCount.Lead;
  const quotePart = openAmount > 0 ? stageAmount.Quote : stageCount.Quote;
  const stageMix: CrmHomeStageMix[] = [
    {
      stage: "Lead",
      count: stageCount.Lead,
      amountLabel: formatCrmMoney(stageAmount.Lead),
      share: shareOf(leadPart, shareBasis),
    },
    {
      stage: "Quote",
      count: stageCount.Quote,
      amountLabel: formatCrmMoney(stageAmount.Quote),
      share: shareOf(quotePart, shareBasis),
    },
  ];

  const prospectCount = openProspectCount(input.prospects);

  return {
    dateLabel: crmHomeDateLabel(now),
    greeting: crmHomeGreeting(input.username, now),
    tenantName: textField(input.tenantName),
    summary: summaryText({
      pastDue: pastDue,
      soon: soon,
      openCount: openCount,
      prospectCount: prospectCount,
      prospectsTruncated: input.prospectsTruncated === true,
    }),
    openAmountLabel: formatCrmMoney(openAmount),
    openCountLabel: countPhrase(openCount, "open deal", "open deals"),
    weightedAmountLabel: formatCrmMoney(Math.round(weighted * 100) / 100),
    wonAmountLabel: formatCrmMoney(wonAmount),
    wonCountLabel: countPhrase(wonCount, "deal", "deals"),
    monthLabel: monthLabel,
    pastDueCount: pastDue,
    stageMix: stageMix,
    deals: deals,
    openDealCount: openCount,
    touches: buildTouches(input.notes, now),
    quotesConverted: input.quotesConverted != null && Number.isFinite(input.quotesConverted) ? input.quotesConverted : null,
    quotesTotal: input.quotesTotal != null && Number.isFinite(input.quotesTotal) ? input.quotesTotal : null,
    quotesConvertedLabel:
      input.quotesConverted != null && Number.isFinite(input.quotesConverted)
        ? String(Math.round(input.quotesConverted))
        : "—",
    quotesTotalLabel:
      input.quotesTotal != null && Number.isFinite(input.quotesTotal) ? String(Math.round(input.quotesTotal)) : "—",
  };
}
