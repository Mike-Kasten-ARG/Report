/**
 * Ask Mike chrome + compact tool payloads for Ask Mike Collections.
 * Reuses the existing drawer / saved-prompt / schedule APIs.
 * UI mounts in CollectionsShell + a light panel on Collections pages.
 * Do not fold this into Aging cards, Task List, letter PDF, or blast email.
 */

import { customerKeyFromTaskId } from "./createTask";
import { localIsoDate } from "./followUp";
import {
  COLLECTIONS_COLLECTORS_HREF,
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LETTERHEAD_HREF,
  COLLECTIONS_LETTER_TYPES_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_NOTES_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
} from "./routes";

export const COLLECTIONS_ASK_SURFACE_IDS = [
  "aging",
  "task-list",
  "collectors",
  "over-promise",
  "letters",
  "letter-types",
  "letterhead",
  "notes",
] as const;

export type CollectionsAskSurface = (typeof COLLECTIONS_ASK_SURFACE_IDS)[number];

export type CollectionsAskStarter = { label: string; question: string };

export const COLLECTIONS_ASK_WELCOME =
  "I'm Mike. Ask who is past due, who broke PTP, what to chase today, letter status, or calendar follow-ups. I only quote numbers Collections already computes.";

/** Desk chips — same five grounded questions on every Collections page. */
export const COLLECTIONS_ASK_STARTERS: CollectionsAskStarter[] = [
  {
    label: "Who's past due",
    question: "Who is past due, and which aging buckets hold the most open AR?",
  },
  {
    label: "Who broke PTP",
    question: "Who broke promise-to-pay, and what is open versus broken PTP?",
  },
  {
    label: "Chase today",
    question: "What should we chase today on the collections calendar and overdue follow-up queue?",
  },
  {
    label: "Letter status",
    question: "What is collection letter status — how many were assigned, printed, or emailed, and for whom?",
  },
  {
    label: "Calendar follow-ups",
    question: "What follow-ups are overdue, due today, and coming up on the collections calendar?",
  },
];

export function collectionsAskSurface(pathname: string): CollectionsAskSurface {
  const path = String(pathname || "");
  if (path === COLLECTIONS_TASK_LIST_HREF || path.indexOf(COLLECTIONS_TASK_LIST_HREF + "/") === 0) {
    return "task-list";
  }
  if (path === COLLECTIONS_COLLECTORS_HREF || path.indexOf(COLLECTIONS_COLLECTORS_HREF + "/") === 0) {
    return "collectors";
  }
  if (path === COLLECTIONS_OVER_PROMISE_HREF || path.indexOf(COLLECTIONS_OVER_PROMISE_HREF + "/") === 0) {
    return "over-promise";
  }
  if (path === COLLECTIONS_LETTER_TYPES_HREF || path.indexOf(COLLECTIONS_LETTER_TYPES_HREF + "/") === 0) {
    return "letter-types";
  }
  if (path === COLLECTIONS_LETTERHEAD_HREF || path.indexOf(COLLECTIONS_LETTERHEAD_HREF + "/") === 0) {
    return "letterhead";
  }
  if (path === COLLECTIONS_NOTES_HREF || path.indexOf(COLLECTIONS_NOTES_HREF + "/") === 0) {
    return "notes";
  }
  if (path === COLLECTIONS_LETTERS_HREF || path.indexOf(COLLECTIONS_LETTERS_HREF + "/") === 0) {
    return "letters";
  }
  return "aging";
}

export function collectionsAskSurfaceLabel(surface: CollectionsAskSurface): string {
  if (surface === "task-list") return "Task List";
  if (surface === "collectors") return "Collectors";
  if (surface === "over-promise") return "Over-promise";
  if (surface === "letters") return "Letters";
  if (surface === "letter-types") return "Letter types";
  if (surface === "letterhead") return "Document settings";
  if (surface === "notes") return "Notes";
  return "Aging";
}

export function collectionsAskStarters(_surface?: CollectionsAskSurface): CollectionsAskStarter[] {
  return COLLECTIONS_ASK_STARTERS.slice();
}

export function collectionsAskContextNote(surface: CollectionsAskSurface): string {
  return "Ask Mike Collections · " + collectionsAskSurfaceLabel(surface);
}

export function collectionsAskHref(surface: CollectionsAskSurface): string {
  if (surface === "task-list") return COLLECTIONS_TASK_LIST_HREF;
  if (surface === "collectors") return COLLECTIONS_COLLECTORS_HREF;
  if (surface === "over-promise") return COLLECTIONS_OVER_PROMISE_HREF;
  if (surface === "letters") return COLLECTIONS_LETTERS_HREF;
  if (surface === "letter-types") return COLLECTIONS_LETTER_TYPES_HREF;
  if (surface === "letterhead") return COLLECTIONS_LETTERHEAD_HREF;
  if (surface === "notes") return COLLECTIONS_NOTES_HREF;
  return COLLECTIONS_HOME_HREF;
}

export function isCollectionsAskSurface(surface: unknown): boolean {
  return String(surface || "").trim() === "collections";
}

export function collectionsAskSystemPrompt(opts?: { customer?: string }): string {
  const customer = String((opts && opts.customer) || "").trim();
  const customerLine = customer
    ? "A customer is already selected: " +
      customer +
      ". Pass that customer on customer-aware Collections tools unless the user names a different account."
    : "If the user names a customer, pass that customer on customer-aware Collections tools.";
  return `You are Mike, the Ask Mike Collections analyst for the signed-in tenant. This is master-only Collections — not Ask Mike BI sales, not CRM, and not Hermes B2B.

Rules:
- Every number must come from a Collections tool result. Never invent, estimate, or reuse figures from chat history unless a tool just returned them.
<<<<<<< HEAD
- Quote aging buckets, letter history, outbound send status (dry-run / mock / skip / block / fail / bounce), follow-ups, promises, notes, invoices exceeding promise, and letterhead exactly as the tools return them.
=======
- Quote aging buckets, letter history, follow-ups, promises, notes, invoices exceeding promise, collector ownership, and letterhead exactly as the tools return them.
>>>>>>> eacc5da (Add Collections collector ownership and consume PTP remaining dollars.)
- Cite the metric name and the as-of / follow-up date from the tool JSON.
- Name the source page in plain language (Aging Dashboard, Task List, Collectors, Letters, Over-promise, Notes, Document settings).
- Next steps should point at Collections routes only: /collections, /collections/homepage, /collections/task-list, /collections/collectors, /collections/over-promise, /collections/letters, /collections/notes, /collections/letterhead, /collections/letter-types.
- If a tool returns error or empty data, say you do not have that data and name the right Collections page. Do not fill gaps with guesses.
- Do not answer sales, inventory, purchasing, GL, scorecard, or generic BI questions. Say those live in Ask Mike BI, not Collections.
- Do not mention Hermes, B2B, or extract freshness. Do not rewrite letter template wording or send email.
- Keep answers short and action-oriented: who to chase, who broke PTP, which letters went out, what is on the calendar.

Tools:
- get_collections_aging: open AR by days-past-due bucket (who's past due).
- get_collections_tasks: follow-up queue from open AR aging.
- get_collections_collectors: collector ownership, balance, overdue follow-ups, broken promises, recovery.
- get_collections_calendar: overdue, today, and upcoming calendar follow-ups.
- get_collections_kpis: manager strip (aging $, open PTP, letters sent, overdue follow-ups, invoices exceeding promise).
- get_collections_letters: letter assign / print / email history plus outbound send ledger (recipient, dry-run/mock/skip/block/fail/bounce). Reads history only — does not send. Live bulk email is blocked.
- get_collections_promises: promise-to-pay, notes, and open disputes / exceptions (who broke PTP; what is not a normal late payment).
- get_collections_over_promise: invoices whose open AR exceeds related PTP.
- get_collections_letterhead: company sender name, whether a logo is set, and letter type names (not template bodies).

${customerLine}`;
}

function addCollectionsTool(hits: string[], name: string) {
  if (hits.indexOf(name) >= 0) return;
  hits.push(name);
}

/** Keyword router used when the Collections surface must not fall back to BI sales tools. */
export function suggestCollectionsAskTools(question: string): string[] {
  const q = String(question || "").toLowerCase();
  const hits: string[] = [];
  if (/past due|aging|bucket|days[- ]past[- ]due|open ar/.test(q)) addCollectionsTool(hits, "get_collections_aging");
  if (
    /broke|broken|\bptp\b|promise to pay|promise-to-pay|call log|notes?\b|dispute|exception|short pay|unapplied|missing pod|\bhold\b/.test(
      q
    )
  ) {
    addCollectionsTool(hits, "get_collections_promises");
  }
  if (/exceed|over-?promise/.test(q)) addCollectionsTool(hits, "get_collections_over_promise");
  if (/chase today|calendar|due today|upcoming follow|follow-?ups?/.test(q)) {
    addCollectionsTool(hits, "get_collections_calendar");
    addCollectionsTool(hits, "get_collections_tasks");
  }
  if (/collector|ownership|who owns|assigned to|recovery|broken promise/.test(q)) {
    addCollectionsTool(hits, "get_collections_collectors");
  }
  if (/letter status|letters? (sent|assigned|printed|emailed)|print pack|blast/.test(q) || /\bletters?\b/.test(q)) {
    addCollectionsTool(hits, "get_collections_letters");
  }
  if (/letterhead|sender|document settings|logo|letter type/.test(q)) {
    addCollectionsTool(hits, "get_collections_letterhead");
  }
  if (/kpi|manager strip|open ptp|overdue follow/.test(q) || !hits.length) {
    addCollectionsTool(hits, "get_collections_kpis");
  }
  if (!hits.length) addCollectionsTool(hits, "get_collections_kpis");
  return hits;
}

export type CompactAskBucket = {
  id: string;
  label: string;
  balance: number;
  invoiceCount: number;
  customerCount: number;
  lettersPath: string;
};

export function compactAgingForAsk(summary: {
  asOf?: string | null;
  source?: string;
  note?: string;
  buckets?: Array<{
    id?: string;
    label?: string;
    balance?: number;
    invoiceCount?: number;
    customerCount?: number;
    lettersPath?: string;
    href?: string;
  }>;
  totals?: {
    balance?: number;
    invoiceCount?: number;
    customerCount?: number;
    overdueBalance?: number;
    overdueInvoiceCount?: number;
  };
}): {
  asOf: string | null;
  source: string;
  note: string;
  buckets: CompactAskBucket[];
  totals: {
    balance: number;
    invoiceCount: number;
    customerCount: number;
    overdueBalance: number;
    overdueInvoiceCount: number;
  };
} {
  const buckets: CompactAskBucket[] = [];
  const list = Array.isArray(summary.buckets) ? summary.buckets : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const id = String(row.id || "").trim();
    if (!id) continue;
    buckets.push({
      id: id,
      label: String(row.label || id),
      balance: Number(row.balance) || 0,
      invoiceCount: Number(row.invoiceCount) || 0,
      customerCount: Number(row.customerCount) || 0,
      lettersPath: String(row.lettersPath || row.href || COLLECTIONS_LETTERS_HREF),
    });
  }
  const totals = summary.totals || {};
  return {
    asOf: summary.asOf ? String(summary.asOf) : null,
    source: String(summary.source || ""),
    note: String(summary.note || ""),
    buckets: buckets,
    totals: {
      balance: Number(totals.balance) || 0,
      invoiceCount: Number(totals.invoiceCount) || 0,
      customerCount: Number(totals.customerCount) || 0,
      overdueBalance: Number(totals.overdueBalance) || 0,
      overdueInvoiceCount: Number(totals.overdueInvoiceCount) || 0,
    },
  };
}

export function compactTasksForAsk(result: {
  note?: string;
  source?: string;
  summary?: {
    openCount?: number;
    highPriority?: number;
    overdueBalance?: number;
    overdueInvoices?: number;
  };
  tasks?: Array<{
    id?: string;
    customerKey?: string;
    customerName?: string;
    balance?: number;
    overdueBalance?: number;
    agingBucket?: string;
    priority?: string;
    followUpAt?: string | null;
    daysPastDue?: number;
    owner?: string | null;
  }>;
}): {
  note: string;
  source: string;
  summary: {
    openCount: number;
    highPriority: number;
    overdueBalance: number;
    overdueInvoices: number;
  };
  top: Array<{
    id: string;
    customerKey: string;
    customerName: string;
    balance: number;
    overdueBalance: number;
    agingBucket: string;
    priority: string;
    followUpAt: string | null;
    daysPastDue: number;
    owner: string | null;
  }>;
} {
  const tasks = Array.isArray(result.tasks) ? result.tasks.slice() : [];
  tasks.sort(function (a, b) {
    const p = priorityRank(a.priority) - priorityRank(b.priority);
    if (p !== 0) return p;
    return (Number(b.overdueBalance) || 0) - (Number(a.overdueBalance) || 0);
  });
  const top = [];
  for (let i = 0; i < tasks.length && top.length < 8; i++) {
    const row = tasks[i];
    top.push({
      id: String(row.id || ""),
      customerKey: String(row.customerKey || ""),
      customerName: String(row.customerName || ""),
      balance: Number(row.balance) || 0,
      overdueBalance: Number(row.overdueBalance) || 0,
      agingBucket: String(row.agingBucket || ""),
      priority: String(row.priority || ""),
      followUpAt: row.followUpAt ? String(row.followUpAt).slice(0, 10) : null,
      daysPastDue: Number(row.daysPastDue) || 0,
      owner: row.owner ? String(row.owner) : null,
    });
  }
  const summary = result.summary || {};
  return {
    note: String(result.note || ""),
    source: String(result.source || ""),
    summary: {
      openCount: Number(summary.openCount) || 0,
      highPriority: Number(summary.highPriority) || 0,
      overdueBalance: Number(summary.overdueBalance) || 0,
      overdueInvoices: Number(summary.overdueInvoices) || 0,
    },
    top: top,
  };
}

function priorityRank(value: unknown) {
  const text = String(value || "");
  if (text === "high") return 0;
  if (text === "medium") return 1;
  return 2;
}

export function compactKpisForAsk(strip: {
  aging?: {
    available?: boolean;
    asOf?: string | null;
    totalBalance?: number;
    buckets?: Array<{ id?: string; label?: string; balance?: number; lettersPath?: string }>;
  };
  openPtp?: { available?: boolean; count?: number; amount?: number; note?: string | null };
  lettersSent?: { available?: boolean; count?: number; amount?: number; note?: string | null };
  overdueFollowUps?: { available?: boolean; count?: number; amount?: number; note?: string | null };
  exceedingPromise?: { available?: boolean; count?: number; amount?: number; note?: string | null };
}): {
  agingTotal: number;
  agingAsOf: string | null;
  buckets: Array<{ id: string; label: string; balance: number; lettersPath: string }>;
  openPtp: { available: boolean; count: number; amount: number; note: string | null };
  lettersSent: { available: boolean; count: number; amount: number; note: string | null };
  overdueFollowUps: { available: boolean; count: number; amount: number; note: string | null };
  exceedingPromise: { available: boolean; count: number; amount: number; note: string | null };
} {
  const aging = strip.aging || {};
  const buckets = [];
  const list = Array.isArray(aging.buckets) ? aging.buckets : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const id = String(row.id || "").trim();
    if (!id) continue;
    buckets.push({
      id: id,
      label: String(row.label || id),
      balance: Number(row.balance) || 0,
      lettersPath: String(row.lettersPath || COLLECTIONS_LETTERS_HREF),
    });
  }
  return {
    agingTotal: Number(aging.totalBalance) || 0,
    agingAsOf: aging.asOf ? String(aging.asOf) : null,
    buckets: buckets,
    openPtp: metric(strip.openPtp),
    lettersSent: metric(strip.lettersSent),
    overdueFollowUps: metric(strip.overdueFollowUps),
    exceedingPromise: metric(strip.exceedingPromise),
  };
}

function metric(row: { available?: boolean; count?: number; amount?: number; note?: string | null } | undefined) {
  const src = row || {};
  return {
    available: !!src.available,
    count: Number(src.count) || 0,
    amount: Number(src.amount) || 0,
    note: src.note ? String(src.note) : null,
  };
}

export function compactLetterSendsForAsk(
  events: Array<{
    when?: string;
    customerId?: string | null;
    recipient?: string | null;
    status?: string | null;
    subject?: string | null;
    invoiceIds?: string[];
    skipReason?: string | null;
  }>
): {
  total: number;
  mocked: number;
  dryRun: number;
  skipped: number;
  blocked: number;
  failed: number;
  bounced: number;
  recent: Array<{
    when: string;
    customerId: string | null;
    recipient: string | null;
    status: string;
    subject: string;
    invoiceCount: number;
  }>;
} {
  const list = Array.isArray(events) ? events : [];
  let mocked = 0;
  let dryRun = 0;
  let skipped = 0;
  let blocked = 0;
  let failed = 0;
  let bounced = 0;
  const recent: Array<{
    when: string;
    customerId: string | null;
    recipient: string | null;
    status: string;
    subject: string;
    invoiceCount: number;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    const status = String(row.status || "");
    if (status === "mocked") mocked += 1;
    else if (status === "dry_run") dryRun += 1;
    else if (status === "skipped") skipped += 1;
    else if (status === "blocked") blocked += 1;
    else if (status === "failed" || status === "error") failed += 1;
    else if (status === "bounced") bounced += 1;
    if (recent.length < 8) {
      recent.push({
        when: String(row.when || "").slice(0, 10),
        customerId: row.customerId ? String(row.customerId) : null,
        recipient: row.recipient ? String(row.recipient) : null,
        status: status,
        subject: String(row.subject || ""),
        invoiceCount: Array.isArray(row.invoiceIds) ? row.invoiceIds.length : 0,
      });
    }
  }
  return {
    total: list.length,
    mocked: mocked,
    dryRun: dryRun,
    skipped: skipped,
    blocked: blocked,
    failed: failed,
    bounced: bounced,
    recent: recent,
  };
}

export function compactLettersForAsk(
  events: Array<{
    action?: string;
    when?: string;
    customerId?: string | null;
    template?: { name?: string; key?: string } | null;
    invoiceIds?: string[];
  }>
): {
  total: number;
  assigned: number;
  printed: number;
  emailed: number;
  recent: Array<{
    action: string;
    when: string;
    customerId: string | null;
    template: string;
    invoiceCount: number;
  }>;
} {
  const list = Array.isArray(events) ? events : [];
  let assigned = 0;
  let printed = 0;
  let emailed = 0;
  const recent: Array<{
    action: string;
    when: string;
    customerId: string | null;
    template: string;
    invoiceCount: number;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row) continue;
    const action = String(row.action || "");
    if (action === "assign") assigned += 1;
    else if (action === "pdf") printed += 1;
    else if (action === "email") emailed += 1;
    if (recent.length < 8) {
      const template = row.template || {};
      const invoiceIds = row.invoiceIds;
      recent.push({
        action: action,
        when: String(row.when || "").slice(0, 10),
        customerId: row.customerId ? String(row.customerId) : null,
        template: String(template.name || template.key || ""),
        invoiceCount: Array.isArray(invoiceIds) ? invoiceIds.length : 0,
      });
    }
  }
  return { total: list.length, assigned: assigned, printed: printed, emailed: emailed, recent: recent };
}

export function compactPromisesForAsk(
  promises: Array<{
    customerId?: string;
    customerName?: string;
    amount?: number;
    remainingAmount?: number;
    followUpAt?: string;
    promisedAt?: string;
    status?: string;
    broken?: boolean;
    invoiceIds?: string[];
  }>,
  notes?: Array<{
    customerId?: string;
    customerName?: string;
    noteType?: string;
    body?: string;
    createdAt?: string;
    promiseId?: string | null;
  }>,
  exceptions?: Array<{
    customerId?: string;
    customerName?: string;
    exceptionType?: string;
    status?: string;
    reason?: string;
    excludeFromAging?: boolean;
  }>
): {
  openCount: number;
  openAmount: number;
  brokenCount: number;
  brokenAmount: number;
  keptCount: number;
  openExceptionCount: number;
  exceptionTypes: string[];
  topBroken: Array<{
    customerId: string;
    customerName: string;
    amount: number;
    followUpAt: string;
    invoiceCount: number;
  }>;
  recentNotes: Array<{
    customerId: string;
    customerName: string;
    noteType: string;
    body: string;
    createdAt: string;
  }>;
} {
  const list = Array.isArray(promises) ? promises : [];
  let openCount = 0;
  let openAmount = 0;
  let brokenCount = 0;
  let brokenAmount = 0;
  let keptCount = 0;
  const broken: Array<{
    customerId: string;
    customerName: string;
    amount: number;
    followUpAt: string;
    invoiceCount: number;
  }> = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const amount =
      row.remainingAmount != null && Number.isFinite(Number(row.remainingAmount))
        ? Number(row.remainingAmount)
        : Number(row.amount) || 0;
    const status = String(row.status || "");
    const isBroken = row.broken === true || status === "broken";
    if (isBroken) {
      brokenCount += 1;
      brokenAmount += amount;
      broken.push({
        customerId: String(row.customerId || ""),
        customerName: String(row.customerName || row.customerId || ""),
        amount: amount,
        followUpAt: String(row.followUpAt || "").slice(0, 10),
        invoiceCount: Array.isArray(row.invoiceIds) ? row.invoiceIds.length : 0,
      });
    } else if (status === "open") {
      openCount += 1;
      openAmount += amount;
    } else if (status === "kept") {
      keptCount += 1;
    }
  }
  broken.sort(function (a, b) {
    return b.amount - a.amount;
  });
  const noteRows = Array.isArray(notes) ? notes : [];
  const recentNotes: Array<{
    customerId: string;
    customerName: string;
    noteType: string;
    body: string;
    createdAt: string;
  }> = [];
  for (let n = 0; n < noteRows.length && recentNotes.length < 6; n++) {
    const note = noteRows[n];
    const body = String(note.body || "").trim();
    recentNotes.push({
      customerId: String(note.customerId || ""),
      customerName: String(note.customerName || note.customerId || ""),
      noteType: String(note.noteType || ""),
      body: body.length > 160 ? body.slice(0, 157) + "…" : body,
      createdAt: String(note.createdAt || "").slice(0, 10),
    });
  }
  const exceptionRows = Array.isArray(exceptions) ? exceptions : [];
  let openExceptionCount = 0;
  const exceptionTypes: string[] = [];
  const seenType: Record<string, true> = {};
  for (let e = 0; e < exceptionRows.length; e++) {
    const row = exceptionRows[e];
    const status = String(row.status || "");
    const active = row.excludeFromAging === true || status === "open" || status === "in_review";
    if (!active) continue;
    openExceptionCount += 1;
    const type = String(row.exceptionType || "").trim();
    if (type && !seenType[type]) {
      seenType[type] = true;
      exceptionTypes.push(type);
    }
  }
  return {
    openCount: openCount,
    openAmount: openAmount,
    brokenCount: brokenCount,
    brokenAmount: brokenAmount,
    keptCount: keptCount,
    openExceptionCount: openExceptionCount,
    exceptionTypes: exceptionTypes,
    topBroken: broken.slice(0, 8),
    recentNotes: recentNotes,
  };
}

export function compactOverPromiseForAsk(payload: {
  source?: string;
  promiseCount?: number;
  summary?: {
    invoiceCount?: number;
    customerCount?: number;
    openAmount?: number;
    promisedAmount?: number;
    deltaAmount?: number;
    brokenCount?: number;
    overPromiseCount?: number;
  };
  rows?: Array<{
    invoiceId?: string;
    customerId?: string;
    customerName?: string;
    openAmount?: number;
    promisedAmount?: number;
    delta?: number;
    reason?: string;
    broken?: boolean;
    bucket?: string;
  }>;
}): {
  source: string;
  promiseCount: number;
  summary: {
    invoiceCount: number;
    customerCount: number;
    openAmount: number;
    promisedAmount: number;
    deltaAmount: number;
    brokenCount: number;
    overPromiseCount: number;
  };
  top: Array<{
    invoiceId: string;
    customerId: string;
    customerName: string;
    openAmount: number;
    promisedAmount: number;
    delta: number;
    reason: string;
    broken: boolean;
    bucket: string;
  }>;
} {
  const summary = payload.summary || {};
  const rows = Array.isArray(payload.rows) ? payload.rows.slice() : [];
  rows.sort(function (a, b) {
    return (Number(b.delta) || 0) - (Number(a.delta) || 0);
  });
  const top: Array<{
    invoiceId: string;
    customerId: string;
    customerName: string;
    openAmount: number;
    promisedAmount: number;
    delta: number;
    reason: string;
    broken: boolean;
    bucket: string;
  }> = [];
  for (let i = 0; i < rows.length && top.length < 8; i++) {
    const row = rows[i];
    top.push({
      invoiceId: String(row.invoiceId || ""),
      customerId: String(row.customerId || ""),
      customerName: String(row.customerName || row.customerId || ""),
      openAmount: Number(row.openAmount) || 0,
      promisedAmount: Number(row.promisedAmount) || 0,
      delta: Number(row.delta) || 0,
      reason: String(row.reason || ""),
      broken: row.broken === true,
      bucket: String(row.bucket || ""),
    });
  }
  return {
    source: String(payload.source || ""),
    promiseCount: Number(payload.promiseCount) || 0,
    summary: {
      invoiceCount: Number(summary.invoiceCount) || 0,
      customerCount: Number(summary.customerCount) || 0,
      openAmount: Number(summary.openAmount) || 0,
      promisedAmount: Number(summary.promisedAmount) || 0,
      deltaAmount: Number(summary.deltaAmount) || 0,
      brokenCount: Number(summary.brokenCount) || 0,
      overPromiseCount: Number(summary.overPromiseCount) || 0,
    },
    top: top,
  };
}

export function compactLetterheadForAsk(
  settings: { senderName?: string; logoUrl?: string | null; updatedAt?: string | null } | null | undefined,
  types?: Array<{ id?: string; name?: string; key?: string; active?: boolean }>
): {
  senderName: string;
  hasLogo: boolean;
  updatedAt: string | null;
  letterTypes: Array<{ id: string; name: string; key: string; active: boolean }>;
} {
  const row = settings || {};
  const catalog = Array.isArray(types) ? types : [];
  const letterTypes: Array<{ id: string; name: string; key: string; active: boolean }> = [];
  for (let i = 0; i < catalog.length && letterTypes.length < 12; i++) {
    const type = catalog[i];
    letterTypes.push({
      id: String(type.id || type.key || ""),
      name: String(type.name || type.key || type.id || ""),
      key: String(type.key || type.id || ""),
      active: type.active !== false,
    });
  }
  return {
    senderName: String(row.senderName || ""),
    hasLogo: !!String(row.logoUrl || "").trim(),
    updatedAt: row.updatedAt ? String(row.updatedAt) : null,
    letterTypes: letterTypes,
  };
}

export function compactCalendarForAsk(
  rows: Array<{
    taskId?: string;
    followUpAt?: string | null;
    customerName?: string | null;
    source?: string;
  }>,
  today?: string
): {
  today: string;
  overdueCount: number;
  todayCount: number;
  upcomingCount: number;
  overdue: Array<{ taskId: string; customerId: string; customerName: string; followUpAt: string; source: string }>;
  dueToday: Array<{ taskId: string; customerId: string; customerName: string; followUpAt: string; source: string }>;
  upcoming: Array<{ taskId: string; customerId: string; customerName: string; followUpAt: string; source: string }>;
} {
  const day = String(today || "").trim() || localIsoDate();
  const overdue: Array<{
    taskId: string;
    customerId: string;
    customerName: string;
    followUpAt: string;
    source: string;
  }> = [];
  const dueToday: Array<{
    taskId: string;
    customerId: string;
    customerName: string;
    followUpAt: string;
    source: string;
  }> = [];
  const upcoming: Array<{
    taskId: string;
    customerId: string;
    customerName: string;
    followUpAt: string;
    source: string;
  }> = [];
  const list = Array.isArray(rows) ? rows.slice() : [];
  list.sort(function (a, b) {
    return String(a.followUpAt || "").localeCompare(String(b.followUpAt || ""));
  });
  for (let i = 0; i < list.length; i++) {
    const iso = String(list[i].followUpAt || "").slice(0, 10);
    if (!iso) continue;
    const taskId = String(list[i].taskId || "");
    const customerId = customerKeyFromTaskId(taskId);
    const item = {
      taskId: taskId,
      customerId: customerId,
      customerName: String(list[i].customerName || customerId || ""),
      followUpAt: iso,
      source: String(list[i].source || "task"),
    };
    if (iso < day) overdue.push(item);
    else if (iso === day) dueToday.push(item);
    else upcoming.push(item);
  }
  return {
    today: day,
    overdueCount: overdue.length,
    todayCount: dueToday.length,
    upcomingCount: upcoming.length,
    overdue: overdue.slice(0, 8),
    dueToday: dueToday.slice(0, 8),
    upcoming: upcoming.slice(0, 8),
  };
}

export function compactCollectorsForAsk(payload: {
  owner?: string;
  collectors?: Array<{
    owner?: string;
    customers?: number;
    balance?: number;
    overdueFollowUps?: number;
    brokenPromises?: number;
    keptPromiseAmount?: number;
    brokenPromiseAmount?: number;
    recoveryRate?: number | null;
  }>;
  unassigned?: { customers?: number; balance?: number; overdueFollowUps?: number; brokenPromises?: number };
  totals?: {
    customers?: number;
    balance?: number;
    overdueFollowUps?: number;
    brokenPromises?: number;
    recoveryRate?: number | null;
  };
  brokenPromises?: Array<{ customerName?: string; amount?: number; owner?: string | null; followUpAt?: string }>;
}): {
  owner: string;
  totals: {
    customers: number;
    balance: number;
    overdueFollowUps: number;
    brokenPromises: number;
    recoveryRate: number | null;
  };
  unassigned: { customers: number; balance: number; overdueFollowUps: number };
  collectors: Array<{
    owner: string;
    customers: number;
    balance: number;
    overdueFollowUps: number;
    brokenPromises: number;
    recoveryRate: number | null;
  }>;
  broken: Array<{ customerName: string; amount: number; owner: string; followUpAt: string }>;
} {
  const collectors = Array.isArray(payload.collectors) ? payload.collectors : [];
  const broken = Array.isArray(payload.brokenPromises) ? payload.brokenPromises : [];
  const totals = payload.totals || {};
  const unassigned = payload.unassigned || {};
  return {
    owner: String(payload.owner || ""),
    totals: {
      customers: Number(totals.customers) || 0,
      balance: Number(totals.balance) || 0,
      overdueFollowUps: Number(totals.overdueFollowUps) || 0,
      brokenPromises: Number(totals.brokenPromises) || 0,
      recoveryRate: totals.recoveryRate == null ? null : Number(totals.recoveryRate),
    },
    unassigned: {
      customers: Number(unassigned.customers) || 0,
      balance: Number(unassigned.balance) || 0,
      overdueFollowUps: Number(unassigned.overdueFollowUps) || 0,
    },
    collectors: collectors.slice(0, 8).map(function (row) {
      return {
        owner: String(row.owner || ""),
        customers: Number(row.customers) || 0,
        balance: Number(row.balance) || 0,
        overdueFollowUps: Number(row.overdueFollowUps) || 0,
        brokenPromises: Number(row.brokenPromises) || 0,
        recoveryRate: row.recoveryRate == null ? null : Number(row.recoveryRate),
      };
    }),
    broken: broken.slice(0, 8).map(function (row) {
      return {
        customerName: String(row.customerName || ""),
        amount: Number(row.amount) || 0,
        owner: String(row.owner || "Unassigned"),
        followUpAt: String(row.followUpAt || ""),
      };
    }),
  };
}

export const COLLECTIONS_ASK_TOOL_NAMES = [
  "get_collections_aging",
  "get_collections_tasks",
  "get_collections_kpis",
  "get_collections_letters",
  "get_collections_promises",
  "get_collections_over_promise",
  "get_collections_letterhead",
  "get_collections_calendar",
  "get_collections_collectors",
] as const;
