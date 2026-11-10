export type CollectionTaskStatus = "open" | "in_progress" | "promised" | "escalated";

export type CollectionTaskPriority = "high" | "medium" | "normal";

export type AgingBucket = "Current" | "1-30" | "31-60" | "61-90" | "91-150" | "150+";

export type CollectionTask = {
  /** Internal queue id (`cust:<customerKey>` or `cust:<tag>|<customerKey>`). */
  id: string;
  /** Open-AR cust_num. Deep-link with customer360Href({ customerKey }). */
  customerKey: string;
  tenantTag?: string;
  customerName: string;
  balance: number;
  overdueBalance: number;
  invoiceCount: number;
  overdueInvoiceCount: number;
  agingBucket: AgingBucket;
  daysPastDue: number;
  oldestDueDate: string | null;
  newestInvoiceDate: string | null;
  salesman: string;
  branch: string;
  status: CollectionTaskStatus;
  priority: CollectionTaskPriority;
  /**
   * Exclusive follow-up / promise date. Field name: `followUpAt`.
   * ISO date `YYYY-MM-DD`. Coder 5 writes promises to this same field.
   */
  followUpAt: string | null;
  /** Not populated until collector assignment exists. */
  owner: string | null;
  /** Aging-derived queue rows, or a manual/PTP follow-up when aging has no row yet. */
  source: "ar-aging" | "follow-up";
};

export type ArAgingCustomerRow = {
  customerKey: string;
  customerName: string;
  tenantTag?: string;
  balance: number;
  overdueBalance: number;
  invoiceCount: number;
  overdueInvoiceCount: number;
  daysPastDue: number;
  oldestDueDate: string | null;
  newestInvoiceDate: string | null;
  salesman: string;
  branch: string;
  current: number;
  due_1_30: number;
  due_31_60: number;
  due_61_90: number;
  due_91_150: number;
  due_150_plus: number;
};

export type CollectionTaskFilters = {
  q?: string;
  agingBucket?: string;
  priority?: string;
  status?: string;
  /** Collector username or `unassigned`. */
  owner?: string;
};

export type CollectionTaskSummary = {
  openCount: number;
  highPriority: number;
  overdueBalance: number;
  overdueInvoices: number;
};

export const AGING_BUCKETS: AgingBucket[] = ["Current", "1-30", "31-60", "61-90", "91-150", "150+"];

export const TASK_STATUSES: CollectionTaskStatus[] = ["open", "in_progress", "promised", "escalated"];

export const TASK_PRIORITIES: CollectionTaskPriority[] = ["high", "medium", "normal"];

export const COLLECTIONS_TASK_NOTE =
  "Tasks are derived from open AR aging. Set a follow-up date to place a customer on the calendar. Promise-to-pay dates use that same follow-up date. Payment posting is not in this release. If aging is empty, create a follow-up task with a customer and date.";

function money(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? value : 0;
}

function int(n: unknown) {
  const value = Number(n);
  return Number.isFinite(value) ? Math.round(value) : 0;
}

function text(value: unknown, fallback: string) {
  const out = String(value || "").trim();
  return out || fallback;
}

function dateText(value: unknown) {
  const out = String(value || "").trim().slice(0, 10);
  return out || null;
}

export function agingBucketFromDue(row: ArAgingCustomerRow): AgingBucket {
  if (money(row.due_150_plus) > 0) return "150+";
  if (money(row.due_91_150) > 0) return "91-150";
  if (money(row.due_61_90) > 0) return "61-90";
  if (money(row.due_31_60) > 0) return "31-60";
  if (money(row.due_1_30) > 0) return "1-30";
  return "Current";
}

export function priorityFromAging(opts: { agingBucket: AgingBucket; daysPastDue: number; overdueBalance: number }): CollectionTaskPriority {
  if (opts.agingBucket === "150+" || opts.agingBucket === "91-150" || opts.daysPastDue >= 90) return "high";
  if (opts.agingBucket === "61-90" || opts.daysPastDue >= 60 || opts.overdueBalance > 0) return "medium";
  return "normal";
}

/** Current, on-time AR is not a collections task yet. */
export function isCollectionsWork(row: ArAgingCustomerRow): boolean {
  if (money(row.overdueBalance) > 0) return true;
  if (int(row.overdueInvoiceCount) > 0) return true;
  if (int(row.daysPastDue) > 0) return true;
  const bucket = agingBucketFromDue(row);
  return bucket !== "Current";
}

export function collectionTaskIdCombined(scope?: { mode?: string } | null): boolean {
  return !!(scope && scope.mode === "combined");
}

export function collectionTaskId(
  tag: string | undefined | null,
  customerKey: string,
  combined?: boolean
): string {
  let cust = String(customerKey || "").trim();
  if (cust.slice(0, 5).toLowerCase() === "cust:") cust = cust.slice(5).trim();
  const pipe = cust.indexOf("|");
  let existingTag = "";
  if (pipe > 0) {
    existingTag = cust.slice(0, pipe).trim();
    cust = cust.slice(pipe + 1).trim();
  }
  if (!combined) return "cust:" + cust;
  const t = String(tag || existingTag || "").trim();
  return t ? "cust:" + t + "|" + cust : "cust:" + cust;
}

export function collectionTaskCustomerKey(taskId: string): string {
  let key = String(taskId || "").trim();
  if (key.slice(0, 5).toLowerCase() === "cust:") key = key.slice(5).trim();
  const pipe = key.indexOf("|");
  return pipe > 0 ? key.slice(pipe + 1).trim() : key;
}

export function collectionTaskTenantTag(taskId: string): string {
  let key = String(taskId || "").trim();
  if (key.slice(0, 5).toLowerCase() === "cust:") key = key.slice(5).trim();
  const pipe = key.indexOf("|");
  return pipe > 0 ? key.slice(0, pipe).trim() : "";
}

export function taskFromArAgingRow(row: ArAgingCustomerRow, combined?: boolean): CollectionTask {
  const customerKey = text(row.customerKey, "Unknown");
  const tenantTag = combined ? text(row.tenantTag, "") || undefined : undefined;
  const agingBucket = agingBucketFromDue(row);
  const daysPastDue = Math.max(0, int(row.daysPastDue));
  const overdueBalance = money(row.overdueBalance);
  return {
    id: collectionTaskId(text(row.tenantTag, ""), customerKey, combined === true),
    customerKey: customerKey,
    tenantTag: tenantTag,
    customerName: text(row.customerName, customerKey),
    balance: money(row.balance),
    overdueBalance: overdueBalance,
    invoiceCount: Math.max(0, int(row.invoiceCount)),
    overdueInvoiceCount: Math.max(0, int(row.overdueInvoiceCount)),
    agingBucket: agingBucket,
    daysPastDue: daysPastDue,
    oldestDueDate: dateText(row.oldestDueDate),
    newestInvoiceDate: dateText(row.newestInvoiceDate),
    salesman: text(row.salesman, "Unknown"),
    branch: text(row.branch, "Unknown"),
    status: "open",
    priority: priorityFromAging({ agingBucket: agingBucket, daysPastDue: daysPastDue, overdueBalance: overdueBalance }),
    followUpAt: null,
    owner: null,
    source: "ar-aging",
  };
}

export function tasksFromArAging(rows: ArAgingCustomerRow[], combined?: boolean): CollectionTask[] {
  const out: CollectionTask[] = [];
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row || money(row.balance) <= 0) continue;
    if (!isCollectionsWork(row)) continue;
    out.push(taskFromArAgingRow(row, combined));
  }
  out.sort(function (a, b) {
    if (a.priority !== b.priority) {
      const rank = { high: 0, medium: 1, normal: 2 };
      return rank[a.priority] - rank[b.priority];
    }
    if (b.daysPastDue !== a.daysPastDue) return b.daysPastDue - a.daysPastDue;
    return b.overdueBalance - a.overdueBalance;
  });
  return out;
}

export function summarizeCollectionTasks(tasks: CollectionTask[]): CollectionTaskSummary {
  const summary: CollectionTaskSummary = {
    openCount: 0,
    highPriority: 0,
    overdueBalance: 0,
    overdueInvoices: 0,
  };
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    summary.openCount += 1;
    if (task.priority === "high") summary.highPriority += 1;
    summary.overdueBalance += task.overdueBalance;
    summary.overdueInvoices += task.overdueInvoiceCount;
  }
  return summary;
}

export function filterCollectionTasks(tasks: CollectionTask[], filters: CollectionTaskFilters): CollectionTask[] {
  const q = String(filters.q || "").trim().toLowerCase();
  const aging = String(filters.agingBucket || "").trim();
  const priority = String(filters.priority || "").trim();
  const status = String(filters.status || "").trim();
  const owner = String(filters.owner || "").trim().toLowerCase();
  const out: CollectionTask[] = [];
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (aging && aging !== "all" && task.source !== "follow-up" && task.agingBucket !== aging) continue;
    if (priority && priority !== "all" && task.priority !== priority) continue;
    if (status && status !== "all" && task.status !== status) continue;
    if (owner && owner !== "all") {
      const taskOwner = String(task.owner || "").trim().toLowerCase();
      if (owner === "unassigned" || owner === "none") {
        if (taskOwner) continue;
      } else if (taskOwner !== owner) {
        continue;
      }
    }
    if (q) {
      const hay =
        (task.customerName + " " + task.customerKey + " " + task.salesman + " " + task.branch + " " + (task.owner || "")).toLowerCase();
      if (hay.indexOf(q) < 0) continue;
    }
    out.push(task);
  }
  return out;
}

export function statusLabel(status: CollectionTaskStatus) {
  if (status === "in_progress") return "In progress";
  if (status === "promised") return "Promised";
  if (status === "escalated") return "Escalated";
  return "Open";
}

export function priorityLabel(priority: CollectionTaskPriority) {
  if (priority === "high") return "High";
  if (priority === "medium") return "Medium";
  return "Normal";
}

export type TaskListAgingBanner = "unavailable" | "empty" | "none";

/**
 * Task List empty-state gate. Aging is only "empty" when the shared eligible
 * invoice population has no invoices. Current-only books are not empty.
 */
export function taskListAgingBanner(opts: {
  loading?: boolean;
  agingUnavailable?: boolean;
  source?: string | null;
  populationInvoiceCount?: number | null;
  hasAgingTasks?: boolean;
}): TaskListAgingBanner {
  if (opts.loading) return "none";
  if (opts.agingUnavailable) return "unavailable";
  const invoices = Number(opts.populationInvoiceCount) || 0;
  if (invoices > 0 || opts.hasAgingTasks) return "none";
  if (opts.source === "follow-up" && invoices === 0) return "empty";
  if (opts.source === "empty" || !opts.source) return "empty";
  return "none";
}
