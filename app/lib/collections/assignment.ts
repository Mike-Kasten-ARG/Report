/**
 * Collector ownership for Ask Mike Collections.
 *
 * Human-facing identity is the collector username (`owner`). Internal user ids
 * stay in the store and never appear on pages, query strings, or Ask Mike.
 * Promise-to-pay stays read-only here — Coder 3 owns kept / broken / cancelled.
 */

import { localIsoDate, normalizeFollowUpAt } from "./followUp";
import { noteTypeLabel } from "./noteModel";
import { displayPromiseStatus, isPromiseBroken, parsePromiseStatus } from "./promiseModel";
import type { CollectionsPtpSummary } from "./ptpConsume";
import { ptpRemaining } from "./ptpConsume";
import {
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_TASK_LIST_HREF,
} from "./routes";
import type { CollectionTask } from "./tasks";

export {
  COLLECTIONS_ASSIGNMENTS_API,
  COLLECTIONS_ASSIGNMENTS_HISTORY_API,
  COLLECTIONS_COLLECTORS_API,
  COLLECTIONS_COLLECTORS_HREF,
} from "./routes";

export const UNASSIGNED_OWNER_KEY = "unassigned";
export const UNASSIGNED_OWNER_LABEL = "Unassigned";

export const OWNER_FIELD = "owner";

export type CollectorAssignment = {
  customerKey: string;
  customerName: string;
  owner: string;
  assignedBy: string | null;
  assignedAt: string;
  reason: string | null;
};

export type CollectorAssignmentHistoryEntry = {
  customerKey: string;
  customerName: string;
  fromOwner: string | null;
  toOwner: string | null;
  actor: string | null;
  assignedAt: string;
  reason: string | null;
};

export type CollectorChoice = {
  owner: string;
};

export type PromiseOutcomeCounts = {
  openCount: number;
  openAmount: number;
  keptCount: number;
  keptAmount: number;
  brokenCount: number;
  brokenAmount: number;
  cancelledCount: number;
  cancelledAmount: number;
};

export type CollectorDesk = {
  owner: string;
  ownerKey: string;
  customers: number;
  tasks: number;
  balance: number;
  overdueBalance: number;
  overdueFollowUps: number;
  overdueFollowUpAmount: number;
  brokenPromises: number;
  brokenPromiseAmount: number;
  keptPromises: number;
  keptPromiseAmount: number;
  cancelledPromises: number;
  openPromises: number;
  openExceptions: number;
  recoveryRate: number | null;
  queueHref: string;
  deskHref: string;
};

export type CollectorActivityKind = "assignment" | "note" | "letter" | "promise";

export type CollectorActivity = {
  at: string;
  kind: CollectorActivityKind;
  owner: string | null;
  customerKey: string;
  customerName: string;
  summary: string;
};

export type CollectorBrokenPromise = {
  customerKey: string;
  customerName: string;
  owner: string | null;
  amount: number;
  followUpAt: string;
  status: string;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function collectorKey(value: unknown): string {
  const raw = text(value).toLowerCase();
  if (!raw || raw === UNASSIGNED_OWNER_KEY || raw === "none" || raw === "clear") {
    return UNASSIGNED_OWNER_KEY;
  }
  return raw.slice(0, 80);
}

export function isUnassignedOwner(value: unknown): boolean {
  return collectorKey(value) === UNASSIGNED_OWNER_KEY;
}

export function displayCollectorOwner(value: unknown): string {
  const label = text(value);
  if (!label || isUnassignedOwner(label)) return UNASSIGNED_OWNER_LABEL;
  return label;
}

export function parseOwnerFilter(value: unknown): string {
  const raw = text(value);
  if (!raw || raw === "all") return "";
  return collectorKey(raw);
}

export function collectionsTaskListHref(opts?: { owner?: string | null; view?: string | null }): string {
  const params = new URLSearchParams();
  const owner = parseOwnerFilter(opts && opts.owner);
  if (owner) params.set("owner", owner);
  const view = text(opts && opts.view);
  if (view && view !== "list") params.set("view", view);
  const qs = params.toString();
  return qs ? COLLECTIONS_TASK_LIST_HREF + "?" + qs : COLLECTIONS_TASK_LIST_HREF;
}

export function collectionsCollectorsHref(opts?: { owner?: string | null }): string {
  const owner = parseOwnerFilter(opts && opts.owner);
  if (!owner) return COLLECTIONS_COLLECTORS_HREF;
  return COLLECTIONS_COLLECTORS_HREF + "?owner=" + encodeURIComponent(owner);
}

export function ownerMatchesFilter(owner: string | null | undefined, filter: string): boolean {
  const wanted = parseOwnerFilter(filter);
  if (!wanted) return true;
  const key = collectorKey(owner);
  return key === wanted;
}

export function applyOwnersToTasks(
  tasks: CollectionTask[],
  byCustomer: Record<string, string>
): CollectionTask[] {
  const list = Array.isArray(tasks) ? tasks : [];
  const out: CollectionTask[] = [];
  for (let i = 0; i < list.length; i++) {
    const task = list[i];
    const owner = text(byCustomer[task.customerKey] || byCustomer[task.id]);
    out.push({ ...task, owner: owner && !isUnassignedOwner(owner) ? owner : null });
  }
  return out;
}

export function assignmentMap(assignments: CollectorAssignment[]): Record<string, string> {
  const out: Record<string, string> = {};
  const list = Array.isArray(assignments) ? assignments : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const customerKey = text(row.customerKey);
    const owner = text(row.owner);
    if (!customerKey || !owner || isUnassignedOwner(owner)) continue;
    out[customerKey] = owner;
  }
  return out;
}

export function emptyPromiseOutcomes(): PromiseOutcomeCounts {
  return {
    openCount: 0,
    openAmount: 0,
    keptCount: 0,
    keptAmount: 0,
    brokenCount: 0,
    brokenAmount: 0,
    cancelledCount: 0,
    cancelledAmount: 0,
  };
}

export function recoveryRate(keptAmount: number, brokenAmount: number): number | null {
  const kept = money(keptAmount);
  const broken = money(brokenAmount);
  const denom = kept + broken;
  if (denom <= 0) return null;
  return Math.round((kept / denom) * 1000) / 1000;
}

/**
 * Consume PTP rows (Coder 3 owns writes). Counts kept / broken / cancelled
 * plus still-open promises. Does not invent a second PTP store.
 */
export function promiseOutcomesFromRows(
  rows: Array<{
    status?: unknown;
    followUpAt?: unknown;
    amount?: unknown;
    remainingAmount?: unknown;
    broken?: unknown;
  }>,
  today?: string
): PromiseOutcomeCounts {
  const day = normalizeFollowUpAt(today) || localIsoDate();
  const out = emptyPromiseOutcomes();
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const amount = ptpRemaining(row);
    const followUpAt = normalizeFollowUpAt(row.followUpAt) || "";
    const stored = parsePromiseStatus(row.status);
    const status = displayPromiseStatus(stored, followUpAt, day);
    const broken = row.broken === true || isPromiseBroken(stored, followUpAt, day);
    if (status === "kept") {
      out.keptCount += 1;
      out.keptAmount += money(row.amount);
      continue;
    }
    if (status === "cancelled") {
      out.cancelledCount += 1;
      out.cancelledAmount += money(row.amount);
      continue;
    }
    if (broken || status === "broken") {
      out.brokenCount += 1;
      out.brokenAmount += amount;
      continue;
    }
    out.openCount += 1;
    out.openAmount += amount;
  }
  return out;
}

/** Prefer Coder 3 summary remaining $; fall back to promise rows. */
export function promiseOutcomesFromSummary(
  summaries: CollectionsPtpSummary[] | undefined,
  rows: Array<{
    customerId?: unknown;
    status?: unknown;
    followUpAt?: unknown;
    amount?: unknown;
    remainingAmount?: unknown;
    broken?: unknown;
  }>,
  today?: string
): PromiseOutcomeCounts {
  const fromRows = promiseOutcomesFromRows(rows, today);
  const list = Array.isArray(summaries) ? summaries : [];
  if (!list.length) return fromRows;
  const out = emptyPromiseOutcomes();
  out.keptCount = fromRows.keptCount;
  out.keptAmount = fromRows.keptAmount;
  out.cancelledCount = fromRows.cancelledCount;
  out.cancelledAmount = fromRows.cancelledAmount;
  for (let i = 0; i < list.length; i++) {
    out.brokenCount += list[i].brokenPromiseCount;
    out.brokenAmount += money(list[i].brokenRemainingAmount);
    out.openCount += list[i].openPromiseCount;
    out.openAmount += money(list[i].remainingAmount);
  }
  return out;
}

function emptyDesk(owner: string): CollectorDesk {
  const ownerKey = collectorKey(owner);
  const label = displayCollectorOwner(owner);
  return {
    owner: label,
    ownerKey: ownerKey,
    customers: 0,
    tasks: 0,
    balance: 0,
    overdueBalance: 0,
    overdueFollowUps: 0,
    overdueFollowUpAmount: 0,
    brokenPromises: 0,
    brokenPromiseAmount: 0,
    keptPromises: 0,
    keptPromiseAmount: 0,
    cancelledPromises: 0,
    openPromises: 0,
    openExceptions: 0,
    recoveryRate: null,
    queueHref: collectionsTaskListHref({ owner: ownerKey }),
    deskHref: collectionsCollectorsHref({ owner: ownerKey }),
  };
}

function addOutcomes(desk: CollectorDesk, outcomes: PromiseOutcomeCounts) {
  desk.brokenPromises += outcomes.brokenCount;
  desk.brokenPromiseAmount += outcomes.brokenAmount;
  desk.keptPromises += outcomes.keptCount;
  desk.keptPromiseAmount += outcomes.keptAmount;
  desk.cancelledPromises += outcomes.cancelledCount;
  desk.openPromises += outcomes.openCount;
  desk.recoveryRate = recoveryRate(desk.keptPromiseAmount, desk.brokenPromiseAmount);
}

export function summarizeCollectorDesks(opts: {
  tasks: CollectionTask[];
  roster?: CollectorChoice[];
  promises?: Array<{
    customerId?: unknown;
    status?: unknown;
    followUpAt?: unknown;
    amount?: unknown;
    remainingAmount?: unknown;
    broken?: unknown;
  }>;
  summaries?: CollectionsPtpSummary[];
  exceptionSummaries?: Array<{ customerId?: unknown; openExceptionCount?: unknown }>;
  today?: string;
}): { collectors: CollectorDesk[]; unassigned: CollectorDesk; totals: CollectorDesk } {
  const today = normalizeFollowUpAt(opts.today) || localIsoDate();
  const tasks = Array.isArray(opts.tasks) ? opts.tasks : [];
  const desks: Record<string, CollectorDesk> = {};
  const roster = Array.isArray(opts.roster) ? opts.roster : [];
  for (let r = 0; r < roster.length; r++) {
    const owner = text(roster[r].owner);
    if (!owner || isUnassignedOwner(owner)) continue;
    const key = collectorKey(owner);
    if (!desks[key]) desks[key] = emptyDesk(owner);
  }

  const unassigned = emptyDesk(UNASSIGNED_OWNER_LABEL);
  const totals = emptyDesk("All collectors");
  totals.ownerKey = "all";
  totals.queueHref = COLLECTIONS_TASK_LIST_HREF;
  totals.deskHref = COLLECTIONS_COLLECTORS_HREF;

  const seenCustomers: Record<string, boolean> = {};
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    const owner = text(task.owner);
    const assigned = owner && !isUnassignedOwner(owner);
    const desk = assigned ? desks[collectorKey(owner)] || (desks[collectorKey(owner)] = emptyDesk(owner)) : unassigned;
    const customerKey = text(task.customerKey);
    if (customerKey && !seenCustomers[desk.ownerKey + ":" + customerKey]) {
      seenCustomers[desk.ownerKey + ":" + customerKey] = true;
      desk.customers += 1;
    }
    desk.tasks += 1;
    desk.balance += money(task.balance);
    desk.overdueBalance += money(task.overdueBalance);
    const followUpAt = normalizeFollowUpAt(task.followUpAt);
    if (followUpAt && followUpAt < today) {
      desk.overdueFollowUps += 1;
      desk.overdueFollowUpAmount += money(task.overdueBalance || task.balance);
    }
  }

  const promises = Array.isArray(opts.promises) ? opts.promises : [];
  const promisesByOwner: Record<string, typeof promises> = {};
  const unassignedPromises: typeof promises = [];
  const ownerByCustomer = assignmentMap(
    tasks.map(function (task) {
      return {
        customerKey: task.customerKey,
        customerName: task.customerName,
        owner: task.owner || "",
        assignedBy: null,
        assignedAt: "",
        reason: null,
      };
    })
  );
  for (let p = 0; p < promises.length; p++) {
    const row = promises[p];
    const customerId = text(row.customerId);
    const owner = ownerByCustomer[customerId] || "";
    if (owner && !isUnassignedOwner(owner)) {
      const key = collectorKey(owner);
      if (!promisesByOwner[key]) promisesByOwner[key] = [];
      promisesByOwner[key].push(row);
    } else {
      unassignedPromises.push(row);
    }
  }

  const summaries = Array.isArray(opts.summaries) ? opts.summaries : [];
  const summariesByOwner: Record<string, CollectionsPtpSummary[]> = {};
  const unassignedSummaries: CollectionsPtpSummary[] = [];
  for (let s = 0; s < summaries.length; s++) {
    const owner = ownerByCustomer[summaries[s].customerId] || "";
    if (owner && !isUnassignedOwner(owner)) {
      const key = collectorKey(owner);
      if (!summariesByOwner[key]) summariesByOwner[key] = [];
      summariesByOwner[key].push(summaries[s]);
    } else {
      unassignedSummaries.push(summaries[s]);
    }
  }

  const keys = Object.keys(desks);
  for (let k = 0; k < keys.length; k++) {
    addOutcomes(
      desks[keys[k]],
      promiseOutcomesFromSummary(summariesByOwner[keys[k]], promisesByOwner[keys[k]] || [], today)
    );
  }
  addOutcomes(unassigned, promiseOutcomesFromSummary(unassignedSummaries, unassignedPromises, today));
  addOutcomes(totals, promiseOutcomesFromSummary(summaries, promises, today));

  const exceptionSummaries = Array.isArray(opts.exceptionSummaries) ? opts.exceptionSummaries : [];
  for (let e = 0; e < exceptionSummaries.length; e++) {
    const row = exceptionSummaries[e];
    const customerId = text(row.customerId);
    const owner = ownerByCustomer[customerId] || "";
    const count = money(row.openExceptionCount);
    const desk =
      owner && !isUnassignedOwner(owner)
        ? desks[collectorKey(owner)] || (desks[collectorKey(owner)] = emptyDesk(owner))
        : unassigned;
    desk.openExceptions += count;
    totals.openExceptions += count;
  }

  totals.customers = 0;
  totals.tasks = tasks.length;
  const allCustomers: Record<string, boolean> = {};
  for (let t = 0; t < tasks.length; t++) {
    totals.balance += money(tasks[t].balance);
    totals.overdueBalance += money(tasks[t].overdueBalance);
    const followUpAt = normalizeFollowUpAt(tasks[t].followUpAt);
    if (followUpAt && followUpAt < today) {
      totals.overdueFollowUps += 1;
      totals.overdueFollowUpAmount += money(tasks[t].overdueBalance || tasks[t].balance);
    }
    const ck = text(tasks[t].customerKey);
    if (ck && !allCustomers[ck]) {
      allCustomers[ck] = true;
      totals.customers += 1;
    }
  }
  totals.recoveryRate = recoveryRate(totals.keptPromiseAmount, totals.brokenPromiseAmount);

  const collectors = keys
    .map(function (key) {
      return desks[key];
    })
    .sort(function (a, b) {
      if (b.overdueBalance !== a.overdueBalance) return b.overdueBalance - a.overdueBalance;
      return a.owner.localeCompare(b.owner);
    });

  return { collectors: collectors, unassigned: unassigned, totals: totals };
}

export function brokenPromisesForOwner(
  promises: Array<{
    customerId?: unknown;
    customerName?: unknown;
    status?: unknown;
    followUpAt?: unknown;
    amount?: unknown;
    remainingAmount?: unknown;
    broken?: unknown;
  }>,
  ownerByCustomer: Record<string, string>,
  ownerFilter?: string,
  today?: string
): CollectorBrokenPromise[] {
  const day = normalizeFollowUpAt(today) || localIsoDate();
  const wanted = parseOwnerFilter(ownerFilter);
  const list = Array.isArray(promises) ? promises : [];
  const out: CollectorBrokenPromise[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const followUpAt = normalizeFollowUpAt(row.followUpAt) || "";
    const stored = parsePromiseStatus(row.status);
    const status = displayPromiseStatus(stored, followUpAt, day);
    const broken = row.broken === true || isPromiseBroken(stored, followUpAt, day);
    if (!broken && status !== "broken") continue;
    const customerKey = text(row.customerId);
    const owner = text(ownerByCustomer[customerKey]) || null;
    if (wanted && !ownerMatchesFilter(owner, wanted)) continue;
    out.push({
      customerKey: customerKey,
      customerName: text(row.customerName) || customerKey || "Unknown",
      owner: owner && !isUnassignedOwner(owner) ? owner : null,
      amount: ptpRemaining(row),
      followUpAt: followUpAt,
      status: "broken",
    });
  }
  out.sort(function (a, b) {
    if (a.followUpAt !== b.followUpAt) return a.followUpAt < b.followUpAt ? -1 : 1;
    return b.amount - a.amount;
  });
  return out;
}

function letterActionLabel(action: unknown): string {
  const raw = text(action).toLowerCase();
  if (raw === "pdf") return "Printed a letter pack";
  if (raw === "email") return "Emailed a letter";
  return "Assigned a letter";
}

function promiseStatusLabel(status: unknown): string {
  const raw = text(status).toLowerCase();
  if (raw === "kept") return "Promise kept";
  if (raw === "broken") return "Promise broken";
  if (raw === "cancelled") return "Promise cancelled";
  return "Open promise";
}

export function collectorActivityFromSources(opts: {
  assignments?: CollectorAssignmentHistoryEntry[];
  notes?: Array<{
    customerId?: unknown;
    customerName?: unknown;
    noteType?: unknown;
    body?: unknown;
    createdBy?: unknown;
    createdAt?: unknown;
  }>;
  letters?: Array<{
    action?: unknown;
    when?: unknown;
    customerId?: unknown;
    user?: { username?: unknown } | null;
    template?: { name?: unknown } | null;
  }>;
  promises?: Array<{
    customerId?: unknown;
    customerName?: unknown;
    status?: unknown;
    followUpAt?: unknown;
    amount?: unknown;
    broken?: unknown;
    createdBy?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  ownerByCustomer?: Record<string, string>;
  ownerFilter?: string;
  today?: string;
  limit?: number;
}): CollectorActivity[] {
  const ownerByCustomer = opts.ownerByCustomer || {};
  const wanted = parseOwnerFilter(opts.ownerFilter);
  const today = normalizeFollowUpAt(opts.today) || localIsoDate();
  const limit = Math.min(80, Math.max(1, Number(opts.limit) || 40));
  const out: CollectorActivity[] = [];

  function ownerFor(customerKey: string, fallback?: string | null): string | null {
    const mapped = text(ownerByCustomer[customerKey]) || text(fallback);
    if (!mapped || isUnassignedOwner(mapped)) return null;
    return mapped;
  }

  function push(row: CollectorActivity) {
    if (wanted && !ownerMatchesFilter(row.owner, wanted)) return;
    out.push(row);
  }

  const history = Array.isArray(opts.assignments) ? opts.assignments : [];
  for (let i = 0; i < history.length; i++) {
    const row = history[i];
    const toOwner = text(row.toOwner);
    const fromOwner = text(row.fromOwner);
    const customerKey = text(row.customerKey);
    let summary = "Assigned to " + displayCollectorOwner(toOwner);
    if (fromOwner && !isUnassignedOwner(fromOwner)) {
      summary = "Moved from " + displayCollectorOwner(fromOwner) + " to " + displayCollectorOwner(toOwner);
    } else if (!toOwner || isUnassignedOwner(toOwner)) {
      summary = "Unassigned" + (fromOwner ? " from " + displayCollectorOwner(fromOwner) : "");
    }
    push({
      at: text(row.assignedAt),
      kind: "assignment",
      owner: ownerFor(customerKey, toOwner || fromOwner),
      customerKey: customerKey,
      customerName: text(row.customerName) || customerKey,
      summary: summary,
    });
  }

  const notes = Array.isArray(opts.notes) ? opts.notes : [];
  for (let n = 0; n < notes.length; n++) {
    const row = notes[n];
    const customerKey = text(row.customerId);
    const body = text(row.body);
    push({
      at: text(row.createdAt),
      kind: "note",
      owner: ownerFor(customerKey, text(row.createdBy)),
      customerKey: customerKey,
      customerName: text(row.customerName) || customerKey,
      summary: noteTypeLabel(row.noteType) + (body ? " — " + body.slice(0, 120) : ""),
    });
  }

  const letters = Array.isArray(opts.letters) ? opts.letters : [];
  for (let L = 0; L < letters.length; L++) {
    const row = letters[L];
    const customerKey = text(row.customerId);
    const template = row.template && text(row.template.name);
    const actor = row.user && text(row.user.username);
    push({
      at: text(row.when),
      kind: "letter",
      owner: ownerFor(customerKey, actor),
      customerKey: customerKey,
      customerName: customerKey || "Unknown",
      summary: letterActionLabel(row.action) + (template ? " (" + template + ")" : ""),
    });
  }

  const promises = Array.isArray(opts.promises) ? opts.promises : [];
  for (let p = 0; p < promises.length; p++) {
    const row = promises[p];
    const followUpAt = normalizeFollowUpAt(row.followUpAt) || "";
    const stored = parsePromiseStatus(row.status);
    const status = displayPromiseStatus(stored, followUpAt, today);
    if (status === "open") continue;
    const customerKey = text(row.customerId);
    const amount = money(row.amount);
    push({
      at: text(row.updatedAt || row.createdAt),
      kind: "promise",
      owner: ownerFor(customerKey, text(row.createdBy)),
      customerKey: customerKey,
      customerName: text(row.customerName) || customerKey,
      summary:
        promiseStatusLabel(status) +
        (amount ? " · " + new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount) : ""),
    });
  }

  out.sort(function (a, b) {
    return text(b.at) < text(a.at) ? -1 : text(b.at) > text(a.at) ? 1 : 0;
  });
  return out.slice(0, limit);
}

export function publicAssignment(row: {
  customerKey?: unknown;
  customerName?: unknown;
  owner?: unknown;
  assignedBy?: unknown;
  assignedAt?: unknown;
  reason?: unknown;
}): CollectorAssignment | null {
  const customerKey = text(row.customerKey);
  const owner = text(row.owner);
  if (!customerKey || !owner || isUnassignedOwner(owner)) return null;
  return {
    customerKey: customerKey,
    customerName: text(row.customerName) || customerKey,
    owner: owner,
    assignedBy: text(row.assignedBy) || null,
    assignedAt: text(row.assignedAt),
    reason: text(row.reason) || null,
  };
}

export function publicHistoryEntry(row: {
  customerKey?: unknown;
  customerName?: unknown;
  fromOwner?: unknown;
  toOwner?: unknown;
  actor?: unknown;
  assignedAt?: unknown;
  reason?: unknown;
}): CollectorAssignmentHistoryEntry | null {
  const customerKey = text(row.customerKey);
  if (!customerKey) return null;
  const fromOwner = text(row.fromOwner);
  const toOwner = text(row.toOwner);
  return {
    customerKey: customerKey,
    customerName: text(row.customerName) || customerKey,
    fromOwner: fromOwner && !isUnassignedOwner(fromOwner) ? fromOwner : null,
    toOwner: toOwner && !isUnassignedOwner(toOwner) ? toOwner : null,
    actor: text(row.actor) || null,
    assignedAt: text(row.assignedAt),
    reason: text(row.reason) || null,
  };
}

export function parseAssignBody(body: unknown): {
  customerKey: string;
  customerName: string;
  owner: string;
  unassign: boolean;
  reason: string | null;
} {
  const row = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const customerKey = text(row.customerKey || row.customerId || row.customer_id || row.custNum || row.taskId).replace(
    /^cust:/i,
    ""
  );
  if (!customerKey) throw new Error("Customer is required");
  const ownerRaw = row.owner != null ? row.owner : row.collector;
  const owner = text(ownerRaw);
  const unassign = ownerRaw == null || owner === "" || isUnassignedOwner(owner);
  return {
    customerKey: customerKey.slice(0, 80),
    customerName: text(row.customerName || row.customer_name || row.customer || customerKey).slice(0, 200) || customerKey,
    owner: unassign ? "" : owner.slice(0, 80),
    unassign: unassign,
    reason: text(row.reason).slice(0, 240) || null,
  };
}

const LEAK =
  /TODO\(backend\)|public\.(collection_|nte_|crm_)|\bcollection_[a-z0-9_]+\b|\bnte_[a-z0-9_]+\b|permission denied|does not exist|GRANT SELECT|authenticator|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

export function humanCollectorError(message: unknown): string {
  const raw = text(message);
  if (!raw) return "Could not update collector assignment.";
  if (LEAK.test(raw) || raw.indexOf("TODO(backend)") === 0) {
    return "Collector assignment is not available yet.";
  }
  return raw;
}

export function formatRecoveryPct(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return Math.round(rate * 100) + "%";
}
