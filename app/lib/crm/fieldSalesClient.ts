/**
 * Field-sales persist + offline-tolerant queue.
 * Writes reuse logFieldActivity / patchOpportunityNextAction. No second store.
 */

import { completeFieldFollowUp, logFieldActivity, patchOpportunityNextAction } from "./fieldPathClient";
import {
  CRM_FIELD_SALES_QUEUE_KEY,
  dequeueFieldSalesWrite,
  enqueueFieldSalesWrite,
  parseFieldSalesQueue,
  type CrmFieldSalesQueuedWrite,
} from "./fieldSales";

function newQueueId(): string {
  const cryptoObj = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") return cryptoObj.randomUUID();
  return "q-" + String(Date.now()) + "-" + String(Math.random()).slice(2, 8);
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readFieldSalesQueue(store?: Storage | null): CrmFieldSalesQueuedWrite[] {
  const box = store === undefined ? storage() : store;
  if (!box) return [];
  try {
    const raw = box.getItem(CRM_FIELD_SALES_QUEUE_KEY);
    return parseFieldSalesQueue(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

export function writeFieldSalesQueue(queue: CrmFieldSalesQueuedWrite[], store?: Storage | null): void {
  const box = store === undefined ? storage() : store;
  if (!box) return;
  try {
    box.setItem(CRM_FIELD_SALES_QUEUE_KEY, JSON.stringify(parseFieldSalesQueue(queue)));
  } catch {
    /* quota / private mode — drop the write rather than invent a sync stack */
  }
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export async function persistFieldSalesWrite(
  write: Omit<CrmFieldSalesQueuedWrite, "id" | "createdAt"> & { id?: string; createdAt?: string },
  opts?: { forceQueue?: boolean; fetcher?: typeof fetch }
): Promise<{ queued: boolean; error: string; id: string }> {
  const row: CrmFieldSalesQueuedWrite = {
    id: write.id || newQueueId(),
    createdAt: write.createdAt || new Date().toISOString(),
    kind: write.kind,
    accountId: write.accountId,
    accountName: write.accountName,
    opportunityId: write.opportunityId,
    opportunityName: write.opportunityName,
    activityId: write.activityId,
    type: write.type,
    body: write.body,
    subject: write.subject,
    followUpAt: write.followUpAt,
    nextAction: write.nextAction,
  };
  if (opts && opts.forceQueue || isBrowserOffline()) {
    const next = enqueueFieldSalesWrite(readFieldSalesQueue(), row);
    writeFieldSalesQueue(next);
    return { queued: true, error: "", id: row.id };
  }

  if (row.kind === "complete" || row.kind === "reschedule") {
    const completed = await completeFieldFollowUp(
      {
        activityId: row.activityId,
        opportunityId: row.opportunityId,
        accountId: row.accountId,
        note: row.body,
        mode: row.kind,
        followUpAt: row.followUpAt,
        nextAction: row.nextAction,
      },
      opts && opts.fetcher
    );
    if (completed.ok) return { queued: false, error: "", id: row.id };
    if (completed.status >= 500 || completed.status === 0) {
      writeFieldSalesQueue(enqueueFieldSalesWrite(readFieldSalesQueue(), row));
      return { queued: true, error: "", id: row.id };
    }
    return { queued: false, error: completed.error || "Failed to save", id: row.id };
  }

  const logged = await logFieldActivity(
    {
      accountId: row.accountId,
      opportunityId: row.opportunityId,
      entityName: row.opportunityName || row.accountName,
      type: row.type,
      body: row.body,
      subject: row.subject,
      followUpAt: row.followUpAt,
    },
    opts && opts.fetcher
  );
  if (!logged.activity) {
    if (logged.status >= 500 || logged.status === 0) {
      writeFieldSalesQueue(enqueueFieldSalesWrite(readFieldSalesQueue(), row));
      return { queued: true, error: "", id: row.id };
    }
    return { queued: false, error: logged.error || "Failed to save", id: row.id };
  }

  if (row.opportunityId && (row.followUpAt || row.nextAction)) {
    await patchOpportunityNextAction(
      row.opportunityId,
      {
        nextAction: row.nextAction,
        nextActionAt: row.followUpAt,
      },
      opts && opts.fetcher
    );
  }
  return { queued: false, error: "", id: row.id };
}

export async function flushFieldSalesQueue(opts?: { fetcher?: typeof fetch }): Promise<{ flushed: number; remaining: number }> {
  if (isBrowserOffline()) {
    return { flushed: 0, remaining: readFieldSalesQueue().length };
  }
  const queue = readFieldSalesQueue();
  let flushed = 0;
  let remaining = queue.slice();
  for (let i = 0; i < queue.length; i++) {
    const row = queue[i];
    const result = await persistFieldSalesWrite(row, { fetcher: opts && opts.fetcher });
    if (result.queued || result.error) continue;
    remaining = dequeueFieldSalesWrite(remaining, row.id);
    flushed += 1;
  }
  writeFieldSalesQueue(remaining);
  return { flushed: flushed, remaining: remaining.length };
}
