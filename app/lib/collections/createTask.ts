/**
 * Manual create-task path for the Task List calendar.
 *
 * Aging-derived tasks stay the default queue. When open AR aging is empty or
 * a customer is not yet collections work, POST /api/collections/tasks still
 * writes followUpAt (same field as PTP) so the customer appears on the calendar.
 */

import { FOLLOW_UP_AT_FIELD, normalizeFollowUpAt } from "./followUp";
import { promiseTaskId } from "./promiseModel";
import {
  collectionTaskCustomerKey,
  collectionTaskId,
  collectionTaskTenantTag,
  type CollectionTask,
} from "./tasks";

export { FOLLOW_UP_AT_FIELD };

export type CreateTaskInput = {
  customerId: string;
  customerName: string;
  followUpAt: string;
  taskId: string;
};

export type StoredFollowUp = {
  taskId: string;
  followUpAt: string;
  customerName?: string | null;
  source?: "task" | "promise";
};

export function customerKeyFromTaskId(taskId: string): string {
  let key = String(taskId || "").trim();
  if (key.slice(0, 5).toLowerCase() === "cust:") key = key.slice(5).trim();
  return key;
}

export function parseCreateTaskBody(body: unknown): CreateTaskInput {
  const row = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const customerId = collectionTaskCustomerKey(
    String(row.customerId || row.customer_id || row.customerKey || row.custNum || row.taskId || "").trim()
  );
  if (!customerId) throw new Error("customerId is required");
  const customerName = String(row.customerName || row.customer_name || row.customer || customerId)
    .trim()
    .slice(0, 200) || customerId;
  const followUpAt = normalizeFollowUpAt(row.followUpAt != null ? row.followUpAt : row.follow_up_at);
  if (!followUpAt) throw new Error("followUpAt is required as an ISO date (YYYY-MM-DD)");
  return {
    customerId: customerId.slice(0, 80),
    customerName: customerName,
    followUpAt: followUpAt,
    taskId: promiseTaskId(customerId),
  };
}

/** Synthetic queue row so a stored follow-up can appear without aging. */
export function taskFromFollowUp(opts: {
  customerId: string;
  customerName?: string | null;
  followUpAt: string;
  tenantTag?: string | null;
  combined?: boolean;
}): CollectionTask {
  const raw = String(opts.customerId || "").trim();
  const combined = opts.combined === true;
  const tenantTag = combined
    ? String(opts.tenantTag || collectionTaskTenantTag(raw) || "").trim() || undefined
    : undefined;
  const customerId = collectionTaskCustomerKey(raw) || customerKeyFromTaskId(raw);
  const followUpAt = normalizeFollowUpAt(opts.followUpAt);
  const name = String(opts.customerName || customerId).trim() || customerId;
  return {
    id: collectionTaskId(tenantTag, customerId, combined),
    customerKey: customerId,
    tenantTag: tenantTag,
    customerName: name,
    balance: 0,
    overdueBalance: 0,
    invoiceCount: 0,
    overdueInvoiceCount: 0,
    agingBucket: "Current",
    daysPastDue: 0,
    oldestDueDate: null,
    newestInvoiceDate: null,
    salesman: "Unknown",
    branch: "Unknown",
    status: "open",
    priority: "normal",
    followUpAt: followUpAt,
    owner: null,
    source: "follow-up",
  };
}

/**
 * Aging rows win when both exist. Stored follow-ups for customers not yet
 * on the aging list are appended so the calendar is not blocked on AR.
 */
export function mergeFollowUpTasks(
  agingTasks: CollectionTask[],
  followUps: StoredFollowUp[],
  combined?: boolean
): CollectionTask[] {
  const aging = Array.isArray(agingTasks) ? agingTasks : [];
  const extras: CollectionTask[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < aging.length; i++) seen[aging[i].id] = true;
  const list = Array.isArray(followUps) ? followUps : [];
  for (let j = 0; j < list.length; j++) {
    const row = list[j];
    const rawId = String(row.taskId || "").trim();
    const listId = collectionTaskId(collectionTaskTenantTag(rawId), collectionTaskCustomerKey(rawId) || rawId, combined === true);
    if (!collectionTaskCustomerKey(listId) || seen[listId]) continue;
    const followUpAt = normalizeFollowUpAt(row.followUpAt);
    if (!followUpAt) continue;
    seen[listId] = true;
    extras.push(
      taskFromFollowUp({
        customerId: listId,
        customerName: row.customerName,
        followUpAt: followUpAt,
        tenantTag: collectionTaskTenantTag(listId),
        combined: combined === true,
      })
    );
  }
  extras.sort(function (a, b) {
    const aDate = a.followUpAt || "";
    const bDate = b.followUpAt || "";
    if (aDate !== bDate) return aDate < bDate ? -1 : 1;
    return a.customerName.localeCompare(b.customerName);
  });
  return aging.concat(extras);
}
