/**
 * Pure account-prep talk-track for Ask Mike CRM.
 * No DB, no React, no drawer/API wiring — Coder 5 mounts the payload.
 * CRM activity notes only (call | email | note).
 * Never invents numbers: absent fields are skipped and listed in `missing`.
 */

export const ACCOUNT_TALK_TRACK_ACTIVITY_KINDS = ["call", "email", "note"] as const;
export type AccountTalkTrackActivityKind = (typeof ACCOUNT_TALK_TRACK_ACTIVITY_KINDS)[number];

/** Desk chip label — Coder 5 wires this; do not mount it here. */
export const CRM_PREP_ACCOUNT_CHIP_LABEL = "Prep this account";

/** Shared 5-beat guidance for the locked user prompt and CRM system prompt. */
export const CRM_PREP_ACCOUNT_GUIDANCE =
  "Give a short talk track with (1) one-line opener, (2) variance flash (YTD vs prior — direction + one driver if present), (3) open opps to mention (name, stage, $), (4) last note/call takeaway, (5) one clear ask. Keep it under ~120 words. No commissions. If a section has no data, say so and skip it.";

/** Locked talk-track prompt. Coder 5 sends this with attached variance / opps / notes. */
export const CRM_PREP_ACCOUNT_QUESTION =
  "Prep me to call this account. Using only the attached variance, open opportunities, and last CRM notes: " +
  CRM_PREP_ACCOUNT_GUIDANCE;

/** Account-call prep only — not bare “prep”, “prepare”, “prepay”, or “prep inventory”. */
export const CRM_PREP_ACCOUNT_ROUTER =
  /\bprep this account\b|\bprep me\b|\btalk[-\s]?track\b|\bcall prep\b/i;

export function isPrepAccountQuestion(question: string): boolean {
  const text = String(question || "");
  // Meeting Brief is a different control — do not steal “prep me for this meeting”.
  if (/\bmeeting\b/i.test(text) && !/\bprep this account\b/i.test(text)) return false;
  return CRM_PREP_ACCOUNT_ROUTER.test(text);
}

/** Chat bubble shows the chip label, not the locked paragraph. */
export function displayCrmPrepAccountPrompt(question: string): string {
  const text = String(question || "");
  return text === CRM_PREP_ACCOUNT_QUESTION ? CRM_PREP_ACCOUNT_CHIP_LABEL : text;
}

/** call | email | note (plus phone/mail aliases). Unknown kinds are not talk-track notes. */
export function isAccountTalkTrackActivityKind(value: unknown): boolean {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!raw) return true;
  return (
    raw === "call" ||
    raw === "phone" ||
    raw === "call_log" ||
    raw === "calllog" ||
    raw === "email" ||
    raw === "mail" ||
    raw === "note"
  );
}

export type AccountTalkTrackDirection = "up" | "down" | "flat";

export type AccountTalkTrackVariance = {
  direction?: AccountTalkTrackDirection | null;
  ytd?: number | null;
  lytd?: number | null;
  delta?: number | null;
  pct?: number | null;
  currentKind?: "YTD" | "MTD" | null;
  /** One driver label (product / line / SKU). */
  driver?: string | null;
  driverDelta?: number | null;
  /** Convenience from existing softness chips — label + delta only. */
  topDownLine?: { label?: string | null; delta?: number | null } | null;
};

export type AccountTalkTrackOpp = {
  name?: string | null;
  stage?: string | null;
  amount?: number | null;
};

export type AccountTalkTrackActivity = {
  kind?: AccountTalkTrackActivityKind | string | null;
  takeaway?: string | null;
  subject?: string | null;
  body?: string | null;
  at?: string | null;
};

export type AccountTalkTrackInput = {
  accountId?: string | null;
  accountLabel?: string | null;
  variance?: AccountTalkTrackVariance | null;
  openOpps?: AccountTalkTrackOpp[] | null;
  lastActivities?: AccountTalkTrackActivity[] | null;
  /** Alias for lastActivities. */
  lastNotes?: AccountTalkTrackActivity[] | null;
};

export type AccountTalkTrackMissing =
  | "account"
  | "variance"
  | "openOpps"
  | "lastNote"
  | "ask";

export type AccountTalkTrack = {
  opener: string;
  varianceFlash: string;
  openOpps: string;
  lastNote: string;
  ask: string;
  prose: string;
  missing: AccountTalkTrackMissing[];
};

const MAX_PROSE_WORDS = 120;
const MAX_OPPS = 3;
const MAX_TAKEAWAY_WORDS = 20;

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

function formatTalkDelta(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (n > 0) return "+" + formatTalkMoney(n);
  if (n < 0) return "-" + formatTalkMoney(Math.abs(n));
  return formatTalkMoney(0);
}

function formatTalkPct(value: number): string {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return sign + String(rounded) + "%";
}

function parseDirection(value: unknown): AccountTalkTrackDirection | "" {
  const raw = text(value).toLowerCase();
  if (raw === "up" || raw === "down" || raw === "flat") return raw;
  return "";
}

function directionFromDelta(delta: number): AccountTalkTrackDirection {
  if (delta < -0.005) return "down";
  if (delta > 0.005) return "up";
  return "flat";
}

function parseActivityKind(value: unknown): AccountTalkTrackActivityKind {
  const raw = text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (raw === "call" || raw === "phone" || raw === "call_log" || raw === "calllog") return "call";
  if (raw === "email" || raw === "mail") return "email";
  return "note";
}

function activityKindLabel(kind: AccountTalkTrackActivityKind): string {
  if (kind === "call") return "call";
  if (kind === "email") return "email";
  return "note";
}

function firstLine(value: unknown): string {
  return text(value).split(/\r?\n/)[0] || "";
}

function activityTakeaway(row: AccountTalkTrackActivity): string {
  return text(row.takeaway) || text(row.subject) || firstLine(row.body);
}

function activityStamp(row: AccountTalkTrackActivity): string {
  return text(row.at);
}

function pickLastActivity(rows: AccountTalkTrackActivity[]): AccountTalkTrackActivity | null {
  let best: AccountTalkTrackActivity | null = null;
  let bestStamp = "";
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isAccountTalkTrackActivityKind(row.kind)) continue;
    if (!activityTakeaway(row)) continue;
    const stamp = activityStamp(row);
    if (!best) {
      best = row;
      bestStamp = stamp;
      continue;
    }
    if (stamp && (!bestStamp || stamp > bestStamp)) {
      best = row;
      bestStamp = stamp;
    }
  }
  return best;
}

function formatOpener(input: AccountTalkTrackInput): string {
  const label = text(input.accountLabel);
  const id = text(input.accountId);
  if (label && id && label !== id) return "Prep " + label + " (" + id + ").";
  if (label) return "Prep " + label + ".";
  if (id) return "Prep account " + id + ".";
  return "";
}

function varianceDriver(variance: AccountTalkTrackVariance): { label: string; delta: number | null } {
  const label = text(variance.driver) || text(variance.topDownLine && variance.topDownLine.label);
  let delta: number | null = null;
  if (hasNumber(variance.driverDelta)) delta = variance.driverDelta;
  else if (variance.topDownLine && hasNumber(variance.topDownLine.delta)) delta = variance.topDownLine.delta;
  return { label: label, delta: delta };
}

function formatVarianceFlash(variance: AccountTalkTrackVariance | null | undefined): string {
  if (!variance) return "";
  const kind = text(variance.currentKind) === "MTD" ? "MTD" : "YTD";
  const ytd = hasNumber(variance.ytd) ? variance.ytd : null;
  const lytd = hasNumber(variance.lytd) ? variance.lytd : null;
  const delta = hasNumber(variance.delta) ? variance.delta : null;
  const pct = hasNumber(variance.pct) ? variance.pct : null;
  let direction = parseDirection(variance.direction);
  if (!direction && ytd != null && lytd != null) direction = directionFromDelta(ytd - lytd);
  if (!direction && delta != null) direction = directionFromDelta(delta);
  const driver = varianceDriver(variance);

  if (ytd == null && lytd == null && delta == null && pct == null && !direction && !driver.label) return "";

  let head = "";
  if (ytd != null && lytd != null) {
    head = kind + " " + formatTalkMoney(ytd) + " vs prior " + formatTalkMoney(lytd);
    if (direction) head += ", " + direction;
    if (delta != null) head += " " + formatTalkDelta(delta);
    if (pct != null) head += " (" + formatTalkPct(pct) + ")";
  } else if (ytd != null) {
    head = kind + " " + formatTalkMoney(ytd);
    if (direction) head += ", " + direction + " vs prior";
    if (delta != null) head += " " + formatTalkDelta(delta);
    if (pct != null) head += " (" + formatTalkPct(pct) + ")";
  } else if (lytd != null) {
    head = kind + " vs prior " + formatTalkMoney(lytd);
    if (direction) head += ", " + direction;
    if (delta != null) head += " " + formatTalkDelta(delta);
    if (pct != null) head += " (" + formatTalkPct(pct) + ")";
  } else if (direction) {
    head = kind + " is " + direction + " vs prior";
    if (delta != null) head += " " + formatTalkDelta(delta);
    if (pct != null) head += " (" + formatTalkPct(pct) + ")";
  } else if (delta != null) {
    head = kind + " vs prior " + formatTalkDelta(delta);
    if (pct != null) head += " (" + formatTalkPct(pct) + ")";
  } else if (pct != null) {
    head = kind + " vs prior " + formatTalkPct(pct);
  }

  if (head && !/[.!?]$/.test(head)) head += ".";
  if (driver.label) {
    const driverBit = hasNumber(driver.delta)
      ? "Driver: " + driver.label + " " + formatTalkDelta(driver.delta) + "."
      : "Driver: " + driver.label + ".";
    head = head ? head + " " + driverBit : driverBit;
  }
  return head;
}

function formatOneOpp(row: AccountTalkTrackOpp): string {
  const name = text(row.name);
  const stage = text(row.stage);
  const amount = hasNumber(row.amount) ? formatTalkMoney(row.amount) : "";
  const bits: string[] = [];
  if (stage) bits.push(stage);
  if (amount) bits.push(amount);
  if (name && bits.length) return name + " (" + bits.join(", ") + ")";
  if (name) return name;
  if (bits.length) return bits.join(", ");
  return "";
}

function formatOpenOpps(rows: AccountTalkTrackOpp[] | null | undefined): string {
  if (!Array.isArray(rows) || !rows.length) return "";
  const formatted: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const line = formatOneOpp(rows[i]);
    if (line) formatted.push(line);
  }
  if (!formatted.length) return "";
  const shown = formatted.slice(0, MAX_OPPS);
  const extra = formatted.length - shown.length;
  let body = "Open: " + shown.join("; ") + ".";
  if (extra > 0) body = "Open: " + shown.join("; ") + "; +" + extra + " more.";
  return body;
}

function formatLastNote(rows: AccountTalkTrackActivity[] | null | undefined): string {
  if (!Array.isArray(rows) || !rows.length) return "";
  const row = pickLastActivity(rows);
  if (!row) return "";
  const takeaway = clipWords(activityTakeaway(row), MAX_TAKEAWAY_WORDS);
  if (!takeaway) return "";
  return "Last " + activityKindLabel(parseActivityKind(row.kind)) + ": " + takeaway + (/[.!?]$/.test(takeaway) ? "" : ".");
}

function formatAsk(opts: {
  accountLabel: string;
  variance: AccountTalkTrackVariance | null;
  openOpps: AccountTalkTrackOpp[];
  lastKind: AccountTalkTrackActivityKind | "";
}): string {
  let firstOppName = "";
  for (let i = 0; i < opts.openOpps.length; i++) {
    firstOppName = text(opts.openOpps[i] && opts.openOpps[i].name);
    if (firstOppName) break;
  }
  if (firstOppName) return "Ask for the next step on " + firstOppName + ".";

  const variance = opts.variance;
  if (variance) {
    const ytd = hasNumber(variance.ytd) ? variance.ytd : null;
    const lytd = hasNumber(variance.lytd) ? variance.lytd : null;
    const delta = hasNumber(variance.delta) ? variance.delta : null;
    const direction =
      parseDirection(variance.direction) ||
      (ytd != null && lytd != null
        ? directionFromDelta(ytd - lytd)
        : delta != null
          ? directionFromDelta(delta)
          : "");
    const driver = varianceDriver(variance);
    if (direction === "down" && driver.label) return "Ask what changed on " + driver.label + ".";
    if (direction === "down") return "Ask what is driving the " + (text(variance.currentKind) || "YTD") + " drop vs prior.";
    if (direction === "up") return "Ask how we protect the " + (text(variance.currentKind) || "YTD") + " gain vs prior.";
    if (direction === "flat") return "Ask what would move " + (text(variance.currentKind) || "YTD") + " vs prior.";
  }

  if (opts.lastKind) return "Ask to confirm the last " + activityKindLabel(opts.lastKind) + ".";
  if (opts.accountLabel) return "Ask what we should cover first.";
  return "";
}

function joinBeats(parts: string[]): string {
  const kept: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = text(parts[i]);
    if (part) kept.push(part);
  }
  return kept.join(" ");
}

function tightenProse(track: AccountTalkTrack): string {
  let prose = joinBeats([
    track.opener,
    track.varianceFlash,
    track.openOpps,
    track.lastNote,
    track.ask,
  ]);
  if (wordCount(prose) <= MAX_PROSE_WORDS) return prose;

  const shorterNote = track.lastNote
    ? track.lastNote.replace(/: .+$/, ": " + clipWords(track.lastNote.replace(/^Last \w+:\s*/, ""), 8) + ".")
    : "";
  prose = joinBeats([track.opener, track.varianceFlash, track.openOpps, shorterNote, track.ask]);
  if (wordCount(prose) <= MAX_PROSE_WORDS) return prose;

  prose = joinBeats([track.opener, track.varianceFlash, track.openOpps, track.ask]);
  if (wordCount(prose) <= MAX_PROSE_WORDS) return prose;

  return joinBeats([track.opener, track.varianceFlash, track.ask]);
}

export function formatAccountTalkTrack(input?: AccountTalkTrackInput | null): AccountTalkTrack {
  const src = input || {};
  const opener = formatOpener(src);
  const varianceFlash = formatVarianceFlash(src.variance);
  const openOpps = formatOpenOpps(src.openOpps);
  const activities = Array.isArray(src.lastActivities)
    ? src.lastActivities
    : Array.isArray(src.lastNotes)
      ? src.lastNotes
      : [];
  const lastNote = formatLastNote(activities);
  const lastRow = pickLastActivity(activities);
  const lastKind = lastRow ? parseActivityKind(lastRow.kind) : "";
  const ask = formatAsk({
    accountLabel: text(src.accountLabel) || text(src.accountId),
    variance: src.variance || null,
    openOpps: Array.isArray(src.openOpps) ? src.openOpps : [],
    lastKind: lastKind,
  });

  const missing: AccountTalkTrackMissing[] = [];
  if (!opener) missing.push("account");
  if (!varianceFlash) missing.push("variance");
  if (!openOpps) missing.push("openOpps");
  if (!lastNote) missing.push("lastNote");
  if (!ask) missing.push("ask");

  const track: AccountTalkTrack = {
    opener: opener,
    varianceFlash: varianceFlash,
    openOpps: openOpps,
    lastNote: lastNote,
    ask: ask,
    prose: "",
    missing: missing,
  };
  track.prose = tightenProse(track);
  return track;
}
