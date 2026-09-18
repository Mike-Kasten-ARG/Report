/**
 * Ask Mike chrome for Ask Mike Collections.
 * Reuses the existing saved-prompt + schedule APIs (#95 / #117).
 * UI mounts in CollectionsShell + a light panel on Aging / Letters / Task List.
 * Do not fold this into Aging cards, Task List, or letter PDF.
 */

import {
  COLLECTIONS_HOME_HREF,
  COLLECTIONS_LETTERS_HREF,
  COLLECTIONS_OVER_PROMISE_HREF,
  COLLECTIONS_TASK_LIST_HREF,
} from "./routes";

export const COLLECTIONS_ASK_SURFACE_IDS = ["aging", "task-list", "letters"] as const;

export type CollectionsAskSurface = (typeof COLLECTIONS_ASK_SURFACE_IDS)[number];

export type CollectionsAskStarter = { label: string; question: string };

export const COLLECTIONS_ASK_WELCOME =
  "I'm Mike. Ask about aging buckets, collection letters, follow-ups, and open AR. I only quote numbers Collections and the AR dashboards already compute.";

const AGING_STARTERS: CollectionsAskStarter[] = [
  {
    label: "Aging by bucket",
    question: "Summarize open AR aging by days-past-due bucket and which bucket has the most dollars.",
  },
  {
    label: "Letters to send",
    question: "Which aging buckets should we send collection letters for first?",
  },
  {
    label: "Overdue follow-ups",
    question: "How many collections follow-ups are overdue, and what is open PTP?",
  },
];

const TASK_STARTERS: CollectionsAskStarter[] = [
  {
    label: "Priority queue",
    question: "Which collections follow-ups are overdue, and who are the highest-priority customers?",
  },
  {
    label: "Aging dollars",
    question: "Summarize open AR aging by days-past-due bucket.",
  },
  {
    label: "Open PTP",
    question: "What is open promise-to-pay and overdue follow-ups on the collections queue?",
  },
  {
    label: "Exceeding promise",
    question: "How many invoices exceed the customer's promise-to-pay, and what is the excess?",
  },
];

const LETTER_STARTERS: CollectionsAskStarter[] = [
  {
    label: "Letters vs aging",
    question: "Which aging buckets should we send collection letters for, and how many letters have been sent?",
  },
  {
    label: "Aging by bucket",
    question: "Summarize open AR aging by days-past-due bucket and customer counts.",
  },
  {
    label: "Follow-up load",
    question: "How many overdue follow-ups and open promises are on the collections queue?",
  },
];

export function collectionsAskSurface(pathname: string): CollectionsAskSurface {
  const path = String(pathname || "");
  if (path === COLLECTIONS_TASK_LIST_HREF || path.indexOf(COLLECTIONS_TASK_LIST_HREF + "/") === 0) {
    return "task-list";
  }
  if (path === COLLECTIONS_OVER_PROMISE_HREF || path.indexOf(COLLECTIONS_OVER_PROMISE_HREF + "/") === 0) {
    return "task-list";
  }
  if (path === COLLECTIONS_LETTERS_HREF || path.indexOf(COLLECTIONS_LETTERS_HREF + "/") === 0) {
    return "letters";
  }
  return "aging";
}

export function collectionsAskSurfaceLabel(surface: CollectionsAskSurface): string {
  if (surface === "task-list") return "Task List";
  if (surface === "letters") return "Letters";
  return "Aging";
}

export function collectionsAskStarters(surface: CollectionsAskSurface): CollectionsAskStarter[] {
  if (surface === "task-list") return TASK_STARTERS.slice();
  if (surface === "letters") return LETTER_STARTERS.slice();
  return AGING_STARTERS.slice();
}

export function collectionsAskContextNote(surface: CollectionsAskSurface): string {
  return "Ask Mike Collections · " + collectionsAskSurfaceLabel(surface);
}

export function collectionsAskHref(surface: CollectionsAskSurface): string {
  if (surface === "task-list") return COLLECTIONS_TASK_LIST_HREF;
  if (surface === "letters") return COLLECTIONS_LETTERS_HREF;
  return COLLECTIONS_HOME_HREF;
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

export const COLLECTIONS_ASK_TOOL_NAMES = [
  "get_collections_aging",
  "get_collections_tasks",
  "get_collections_kpis",
] as const;
