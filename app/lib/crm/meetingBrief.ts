/**
 * Pure 60-second meeting Brief for Ask Mike CRM.
 * Not the 5-beat account talk-track — this glues buy / variance / opps / last touch.
 * No DB, no React. Never invents numbers: absent fields are skipped and listed in `missing`.
 */

import {
  formatAccountTalkTrack,
  type AccountTalkTrackActivity,
  type AccountTalkTrackOpp,
  type AccountTalkTrackVariance,
} from "./accountTalkTrack";

export const CRM_PREP_MEETING_CHIP_LABEL = "Prep this meeting";

export const CRM_PREP_MEETING_GUIDANCE =
  "Give a ~60-second meeting Brief: (1) who you are walking into, (2) recent buy / purchase signal, (3) variance if present, (4) open opportunities, (5) last touch / recent CRM activity, (6) one clear open. Keep it under ~150 words. No commissions. If a section has no data, skip it.";

export const CRM_PREP_MEETING_QUESTION =
  "Prep this meeting. Using only the attached recent buy, variance, open opportunities, and last CRM touch: " +
  CRM_PREP_MEETING_GUIDANCE;

/** Meeting Brief only — not “prep this account”, bare “prep”, or “prep inventory”. */
export const CRM_PREP_MEETING_ROUTER =
  /\bprep this meeting\b|\bprep the meeting\b|\bmeeting brief\b|\bprep(?: me)? for (?:this |the )?meeting\b|\bprep meeting\b/i;

export function isPrepMeetingQuestion(question: string): boolean {
  return CRM_PREP_MEETING_ROUTER.test(String(question || ""));
}

export function displayCrmPrepMeetingPrompt(question: string): string {
  const text = String(question || "");
  return text === CRM_PREP_MEETING_QUESTION ? CRM_PREP_MEETING_CHIP_LABEL : text;
}

/** Trailing account name after “prep this meeting …”. Ignores the locked chip prompt. */
export function namedAccountFromPrepMeetingQuestion(question: string): string {
  const raw = String(question || "").trim();
  if (!raw || raw === CRM_PREP_MEETING_QUESTION || raw === CRM_PREP_MEETING_CHIP_LABEL) return "";
  const stripped = raw
    .replace(
      /^\s*(?:please\s+)?(?:prep this meeting|prep the meeting|prep meeting|meeting brief|prep(?: me)? for (?:this |the )?meeting)\b[\s,.:;-]*/i,
      ""
    )
    .trim();
  if (!stripped || stripped === raw) return "";
  if (/^using only\b/i.test(stripped)) return "";
  if (stripped.length > 80) return "";
  return stripped.replace(/[.?!]+$/, "").trim();
}

export type MeetingBuyKind = "converted_quote" | "booked_so" | "ytd_invoices";

export type MeetingBuySignal = {
  kind?: MeetingBuyKind | null;
  label?: string | null;
  amount?: number | null;
  at?: string | null;
  invoices?: number | null;
  product?: string | null;
  soOrderNum?: string | null;
};

export type MeetingBriefInput = {
  accountId?: string | null;
  accountLabel?: string | null;
  accountName?: string | null;
  salesman?: string | null;
  creditHold?: boolean | null;
  opportunityName?: string | null;
  followUpAt?: string | null;
  buy?: MeetingBuySignal | null;
  variance?: AccountTalkTrackVariance | null;
  openOpps?: AccountTalkTrackOpp[] | null;
  lastActivities?: AccountTalkTrackActivity[] | null;
  lastNotes?: AccountTalkTrackActivity[] | null;
  /** Date-only last touch when CRM notes have no takeaway. */
  lastTouchAt?: string | null;
};

export type MeetingBriefMissing =
  | "account"
  | "buy"
  | "variance"
  | "openOpps"
  | "lastTouch"
  | "ask";

export type MeetingBrief = {
  opener: string;
  recentBuy: string;
  varianceFlash: string;
  openOpps: string;
  lastTouch: string;
  ask: string;
  text: string;
  missing: MeetingBriefMissing[];
};

const MAX_PROSE_WORDS = 150;
const MAX_TAKEAWAY_WORDS = 16;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function hasNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function wordCount(value: string): number {
  const parts = String(value || "")
    .trim()
    .split(/\s+/);
  if (parts.length === 1 && !parts[0]) return 0;
  return parts.length;
}

function clipWords(value: string, max: number): string {
  const parts = text(value).split(/\s+/).filter(Boolean);
  if (parts.length <= max) return parts.join(" ");
  return parts.slice(0, max).join(" ");
}

function formatTalkMoney(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000000) {
    const body = (abs / 1000000).toFixed(1).replace(/\.0$/, "");
    return sign + "$" + body + "M";
  }
  if (abs >= 1000) {
    const body = (abs / 1000).toFixed(1).replace(/\.0$/, "");
    return sign + "$" + body + "K";
  }
  return sign + "$" + Math.round(abs).toLocaleString("en-US");
}

function prettyDay(iso: string): string {
  const raw = text(iso);
  if (!raw) return "";
  const day = raw.slice(0, 10);
  const parts = day.split("-");
  if (parts.length < 3) return day || raw;
  const year = parts[0];
  const month = parseInt(parts[1], 10);
  const date = parseInt(parts[2], 10);
  if (!year || !month || !date || month < 1 || month > 12) return day;
  return MONTH_SHORT[month - 1] + " " + date;
}

function joinBeats(parts: string[]): string {
  const kept: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = text(parts[i]);
    if (part) kept.push(part);
  }
  return kept.join(" ");
}

function endSentence(value: string): string {
  const line = text(value);
  if (!line) return "";
  return /[.!?]$/.test(line) ? line : line + ".";
}

function firstLine(value: unknown): string {
  return text(value).split(/\r?\n/)[0] || "";
}

function accountLabel(input: MeetingBriefInput): string {
  return text(input.accountName) || text(input.accountLabel) || text(input.accountId);
}

function formatOpener(input: MeetingBriefInput): string {
  const label = accountLabel(input);
  const opp = text(input.opportunityName);
  const when = prettyDay(text(input.followUpAt));
  if (!label && !opp) return "";
  let head = label ? "60-second brief for " + label : "60-second meeting brief";
  if (opp && opp !== label) head += " — " + opp;
  if (when) head += " (" + when + ")";
  return endSentence(head);
}

function formatRecentBuy(buy: MeetingBuySignal | null | undefined): string {
  if (!buy) return "";
  const kind = text(buy.kind);
  const label = text(buy.label);
  const product = text(buy.product);
  const amount = hasNumber(buy.amount) ? formatTalkMoney(buy.amount) : "";
  const when = prettyDay(text(buy.at));
  const invoices = hasNumber(buy.invoices) ? buy.invoices : null;
  const so = text(buy.soOrderNum);

  if (kind === "converted_quote" || kind === "booked_so") {
    const noun = kind === "booked_so" ? "SO" : "quote";
    let line = "Last buy: " + (label ? noun + " " + label : "converted " + noun);
    if (when) line += " " + when;
    if (amount) line += " · " + amount;
    if (so && so !== label) line += " (SO " + so + ")";
    if (product) line += ". " + product;
    return endSentence(line);
  }

  if (kind === "ytd_invoices") {
    let line = "Buying:";
    if (amount) line += " YTD " + amount;
    if (invoices != null) line += (amount ? " across " : " ") + invoices + (invoices === 1 ? " invoice" : " invoices");
    if (product) line += ". Top line " + product;
    if (line === "Buying:") return "";
    return endSentence(line);
  }

  if (!label && !amount && !product && invoices == null) return "";
  let line = "Recent buy";
  if (label) line += ": " + label;
  if (amount) line += (label ? " · " : ": ") + amount;
  if (when) line += " (" + when + ")";
  if (product) line += ". " + product;
  return endSentence(line);
}

function formatLastTouch(
  rows: AccountTalkTrackActivity[] | null | undefined,
  lastTouchAt?: string | null
): string {
  if (Array.isArray(rows) && rows.length) {
    let best: AccountTalkTrackActivity | null = null;
    let bestStamp = "";
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const takeaway = text(row.takeaway) || text(row.subject) || firstLine(row.body);
      if (!takeaway) continue;
      const stamp = text(row.at);
      if (!best || (stamp && (!bestStamp || stamp > bestStamp))) {
        best = row;
        bestStamp = stamp;
      }
    }
    if (best) {
      const takeaway = clipWords(text(best.takeaway) || text(best.subject) || firstLine(best.body), MAX_TAKEAWAY_WORDS);
      if (takeaway) {
        const kindRaw = text(best.kind).toLowerCase();
        const kind =
          kindRaw === "call" || kindRaw === "phone"
            ? "call"
            : kindRaw === "email" || kindRaw === "mail"
              ? "email"
              : "note";
        const when = prettyDay(text(best.at) || text(lastTouchAt));
        return endSentence("Last " + kind + (when ? " " + when : "") + ": " + takeaway);
      }
    }
  }
  const when = prettyDay(text(lastTouchAt));
  if (!when) return "";
  return endSentence("Last touch " + when);
}

function formatWatch(input: MeetingBriefInput): string {
  if (input.creditHold === true) return "Credit hold — confirm terms before quoting.";
  return "";
}

function formatAsk(opts: {
  accountLabel: string;
  buy: MeetingBuySignal | null;
  openOpps: AccountTalkTrackOpp[];
  lastTouch: string;
}): string {
  let firstOpp = "";
  for (let i = 0; i < opts.openOpps.length; i++) {
    firstOpp = text(opts.openOpps[i] && opts.openOpps[i].name);
    if (firstOpp) break;
  }
  if (firstOpp) return "Open with the next step on " + firstOpp + ".";
  if (opts.buy && (opts.buy.kind === "converted_quote" || opts.buy.kind === "booked_so")) {
    return "Open with the last buy, then what they need next.";
  }
  if (opts.lastTouch) return "Confirm the last touch, then ask what to cover first.";
  if (opts.accountLabel) return "Ask what we should cover first.";
  return "";
}

export function formatMeetingBrief(input?: MeetingBriefInput | null): MeetingBrief {
  const src = input || {};
  const opener = formatOpener(src);
  const recentBuy = formatRecentBuy(src.buy);
  const track = formatAccountTalkTrack({
    accountId: src.accountId,
    accountLabel: accountLabel(src),
    variance: src.variance,
    openOpps: src.openOpps,
    lastActivities: src.lastActivities || src.lastNotes,
  });
  const lastTouch = formatLastTouch(src.lastActivities || src.lastNotes, src.lastTouchAt);
  const watch = formatWatch(src);
  const ask = formatAsk({
    accountLabel: accountLabel(src),
    buy: src.buy || null,
    openOpps: Array.isArray(src.openOpps) ? src.openOpps : [],
    lastTouch: lastTouch,
  });

  const missing: MeetingBriefMissing[] = [];
  if (!opener) missing.push("account");
  if (!recentBuy) missing.push("buy");
  if (!track.varianceFlash) missing.push("variance");
  if (!track.openOpps) missing.push("openOpps");
  if (!lastTouch) missing.push("lastTouch");
  if (!ask) missing.push("ask");

  const brief: MeetingBrief = {
    opener: opener,
    recentBuy: recentBuy,
    varianceFlash: track.varianceFlash,
    openOpps: track.openOpps,
    lastTouch: lastTouch,
    ask: ask,
    text: "",
    missing: missing,
  };

  let prose = joinBeats([
    brief.opener,
    brief.recentBuy,
    brief.varianceFlash,
    brief.openOpps,
    brief.lastTouch,
    watch,
    brief.ask,
  ]);
  if (wordCount(prose) > MAX_PROSE_WORDS) {
    prose = joinBeats([brief.opener, brief.recentBuy, brief.varianceFlash, brief.openOpps, brief.ask]);
  }
  if (wordCount(prose) > MAX_PROSE_WORDS) {
    prose = joinBeats([brief.opener, brief.recentBuy, brief.varianceFlash, brief.ask]);
  }
  brief.text = prose;
  return brief;
}
