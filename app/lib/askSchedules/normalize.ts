import {
  ASK_SCHEDULE_DEFAULT_CADENCE,
  ASK_SCHEDULE_DEFAULT_SEND_TIME,
  ASK_SCHEDULE_DEFAULT_TIMEZONE,
  type AskScheduleCadence,
} from "./types";

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function uniqueStrings(items: string[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const v = items[i];
    if (!v || seen[v]) continue;
    seen[v] = true;
    out.push(v);
  }
  return out;
}

export function isLikelyEmail(value: string) {
  const t = value.trim().toLowerCase();
  const at = t.indexOf("@");
  if (at <= 0) return false;
  const dot = t.indexOf(".", at + 1);
  return dot > at + 1 && dot < t.length - 1 && t.indexOf(" ") < 0;
}

export function normalizeRecipients(value: unknown): string[] {
  const raw = parseJsonArray(value);
  const emails: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const text = String(raw[i] || "")
      .trim()
      .toLowerCase();
    if (isLikelyEmail(text)) emails.push(text);
  }
  return uniqueStrings(emails);
}

export function normalizeSendTime(value: unknown): string {
  const text = String(value || "").trim();
  if (!/^[0-9]{1,2}:[0-9]{2}$/.test(text)) return ASK_SCHEDULE_DEFAULT_SEND_TIME;
  const parts = text.split(":");
  const hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return ASK_SCHEDULE_DEFAULT_SEND_TIME;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function sendTimeToMinutes(sendTime: string) {
  const normalized = normalizeSendTime(sendTime);
  const parts = normalized.split(":");
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

export function normalizeTimezone(value: unknown): string {
  const text = String(value || "").trim();
  if (!text) return ASK_SCHEDULE_DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: text }).format(new Date());
    return text;
  } catch {
    return ASK_SCHEDULE_DEFAULT_TIMEZONE;
  }
}

export type ZonedClock = {
  weekday: number;
  minutes: number;
  localDate: string;
  hhmm: string;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function zonedClock(now: Date, timeZone: string): ZonedClock {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const map: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    map[parts[i].type] = parts[i].value;
  }
  let hour = parseInt(map.hour || "0", 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(map.minute || "0", 10);
  const weekdayName = map.weekday || "Mon";
  const weekday = WEEKDAY_INDEX[weekdayName] != null ? WEEKDAY_INDEX[weekdayName] : 1;
  const hhmm = String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  return {
    weekday: weekday,
    minutes: hour * 60 + minute,
    localDate: (map.year || "1970") + "-" + (map.month || "01") + "-" + (map.day || "01"),
    hhmm: hhmm,
  };
}

export function normalizeCadence(value: unknown): AskScheduleCadence {
  const raw = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  if (raw === "daily") return "daily";
  return ASK_SCHEDULE_DEFAULT_CADENCE;
}

export function daysOfWeekForCadence(cadence: AskScheduleCadence): number[] {
  if (cadence === "daily") return [0, 1, 2, 3, 4, 5, 6];
  return [1, 2, 3, 4, 5];
}

export function cadenceLabel(cadence: AskScheduleCadence): string {
  return cadence === "daily" ? "Daily" : "Weekdays";
}

export function normalizeOwnerEmail(value: unknown): string {
  const text = String(value == null ? "" : value)
    .trim()
    .toLowerCase();
  return isLikelyEmail(text) ? text : "";
}

export function requireOwnerEmail(value: unknown): string {
  const email = normalizeOwnerEmail(value);
  if (!email) throw new Error("Your email is required");
  return email;
}

export function normalizeExtraRecipients(value: unknown): string[] {
  return normalizeRecipients(value);
}

export function mergeRecipients(ownerEmail: string, extras: string[]): string[] {
  const raw: string[] = [];
  if (ownerEmail) raw.push(ownerEmail);
  for (let i = 0; i < extras.length; i++) raw.push(extras[i]);
  return normalizeRecipients(raw);
}

export function normalizeAskTimezone(value: unknown): string {
  return normalizeTimezone(value) || ASK_SCHEDULE_DEFAULT_TIMEZONE;
}

export function normalizeAskSendTime(value: unknown): string {
  return normalizeSendTime(value) || ASK_SCHEDULE_DEFAULT_SEND_TIME;
}

export type AskScheduleDue = {
  due: boolean;
  reason: "disabled" | "wrong_day" | "before_send_time" | "already_sent" | "due";
  clock: ZonedClock;
};

export function isAskScheduleDue(opts: {
  enabled: boolean;
  cadence: AskScheduleCadence;
  sendTime: string;
  timezone: string;
  lastSentLocalDate: string | null;
  now: Date;
}): AskScheduleDue {
  const timezone = normalizeAskTimezone(opts.timezone);
  const clock = zonedClock(opts.now, timezone);
  if (!opts.enabled) return { due: false, reason: "disabled", clock: clock };
  const days = daysOfWeekForCadence(opts.cadence);
  let dayOk = false;
  for (let i = 0; i < days.length; i++) {
    if (days[i] === clock.weekday) {
      dayOk = true;
      break;
    }
  }
  if (!dayOk) return { due: false, reason: "wrong_day", clock: clock };
  if (clock.minutes < sendTimeToMinutes(opts.sendTime)) {
    return { due: false, reason: "before_send_time", clock: clock };
  }
  if (opts.lastSentLocalDate && opts.lastSentLocalDate === clock.localDate) {
    return { due: false, reason: "already_sent", clock: clock };
  }
  return { due: true, reason: "due", clock: clock };
}
