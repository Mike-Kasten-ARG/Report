import { applyOwnersToTasks } from "./assignment";
import { loadAssignmentMap } from "./assignmentStore";
import { mergeFollowUpTasks } from "./createTask";
import { applyFollowUps } from "./followUp";
import { loadFollowUpRows } from "./followUpStore";
import {
  loadEligibleInvoicePopulation,
  tasksFromEligibleInvoices,
  type EligibleInvoiceLoadResult,
  type EligibleInvoicePopulation,
  type EligibleTaskExclusion,
} from "./eligibleInvoices";
import { customerKeyFromTaskId } from "./createTask";
import {
  COLLECTIONS_TASK_NOTE,
  collectionTaskCustomerKey,
  collectionTaskId,
  collectionTaskIdCombined,
  filterCollectionTasks,
  summarizeCollectionTasks,
  type CollectionTask,
  type CollectionTaskFilters,
  type CollectionTaskSummary,
} from "./tasks";
import { loggedGenericError } from "../http/publicErrorMessage";
import type { TenantScope } from "../tenant-scope";

export type CollectionTaskListResult = {
  tasks: CollectionTask[];
  summary: CollectionTaskSummary;
  source: "ar-aging" | "follow-up" | "empty";
  note: string;
  agingUnavailable?: boolean;
  error?: string;
  exclusion?: EligibleTaskExclusion;
  population?: { invoiceCount: number; customerCount: number; balance: number };
};

function asExclusionNote(exclusion?: EligibleTaskExclusion) {
  if (!exclusion || !exclusion.customerCount) return "";
  return (
    " Task List shows overdue customers from that same book. " +
    exclusion.customerCount +
    " current / not-yet-due customer" +
    (exclusion.customerCount === 1 ? "" : "s") +
    " (" +
    exclusion.invoiceCount +
    " invoice" +
    (exclusion.invoiceCount === 1 ? "" : "s") +
    ") stay on Aging and Letters."
  );
}

function tenantIdsFromOpts(tenantId?: string | string[]): string[] {
  if (Array.isArray(tenantId)) {
    const out: string[] = [];
    for (let i = 0; i < tenantId.length; i++) {
      const id = String(tenantId[i] || "").trim();
      if (id) out.push(id);
    }
    return out;
  }
  const id = String(tenantId || "").trim();
  return id ? [id] : [];
}

function tenantTagForId(scope: TenantScope | undefined, tenantId: string): string {
  if (!scope) return "";
  for (let i = 0; i < scope.tenants.length; i++) {
    if (scope.tenants[i].id === tenantId) return scope.tenants[i].tag;
  }
  return "";
}

function recordOwnerLookups(
  ownersByTaskId: Record<string, string>,
  owners: Record<string, string>,
  tag: string,
  combined: boolean
) {
  const keys = Object.keys(owners);
  for (let i = 0; i < keys.length; i++) {
    const cust = keys[i];
    const owner = owners[cust];
    if (!owner) continue;
    ownersByTaskId[collectionTaskId(tag, cust, combined)] = owner;
    if (!combined) {
      ownersByTaskId[cust] = owner;
      ownersByTaskId["cust:" + cust] = owner;
    }
  }
}

async function stampAndMergeFollowUps(
  agingTasks: CollectionTask[],
  tenantIds: string[],
  scope?: TenantScope
): Promise<CollectionTask[]> {
  if (!tenantIds.length) return agingTasks;
  const combined = collectionTaskIdCombined(scope);
  let stamped = agingTasks.slice();
  const extraRows: Array<{ taskId: string; followUpAt: string; customerName?: string | null; source?: "task" | "promise" }> = [];
  const ownersByTaskId: Record<string, string> = {};

  for (let t = 0; t < tenantIds.length; t++) {
    const id = tenantIds[t];
    const tag = tenantTagForId(scope, id);
    const [rows, owners] = await Promise.all([loadFollowUpRows(id), loadAssignmentMap(id)]);
    recordOwnerLookups(ownersByTaskId, owners, tag, combined);
    const byTaskId: Record<string, string> = {};
    for (let i = 0; i < rows.length; i++) {
      const cust = collectionTaskCustomerKey(rows[i].taskId) || customerKeyFromTaskId(rows[i].taskId);
      const listId = collectionTaskId(tag, cust, combined);
      byTaskId[listId] = rows[i].followUpAt;
      byTaskId[rows[i].taskId] = rows[i].followUpAt;
      extraRows.push({
        taskId: listId,
        followUpAt: rows[i].followUpAt,
        customerName: rows[i].customerName,
        source: rows[i].source,
      });
    }
    const mine: CollectionTask[] = [];
    const others: CollectionTask[] = [];
    for (let i = 0; i < stamped.length; i++) {
      const task = stamped[i];
      if (combined && tag && task.tenantTag && task.tenantTag !== tag) others.push(task);
      else mine.push(task);
    }
    const applied = applyFollowUps(mine, byTaskId);
    stamped = applied.concat(others);
  }

  const merged = mergeFollowUpTasks(stamped, extraRows, combined);
  if (!Object.keys(ownersByTaskId).length) return applyOwnersToTasks(merged, {});
  const out: CollectionTask[] = [];
  for (let i = 0; i < merged.length; i++) {
    const task = merged[i];
    const owner = ownersByTaskId[task.id] || ownersByTaskId[task.customerKey] || ownersByTaskId["cust:" + task.customerKey];
    out.push(owner ? Object.assign({}, task, { owner: owner }) : task);
  }
  return out;
}

export async function loadCollectionTasks(opts: {
  companyTag?: string;
  tenantTags?: string[];
  scope?: TenantScope;
  tenantId?: string | string[];
  filters?: CollectionTaskFilters;
}): Promise<CollectionTaskListResult> {
  const empty: CollectionTaskListResult = {
    tasks: [],
    summary: summarizeCollectionTasks([]),
    source: "empty",
    note: COLLECTIONS_TASK_NOTE,
  };
  const AGING_UNAVAILABLE_NOTE =
    " Open AR aging is not available yet. Create a follow-up task with a customer # and date.";

  async function withFollowUps(
    agingTasks: CollectionTask[],
    extras?: {
      agingUnavailable?: boolean;
      error?: string;
      exclusion?: EligibleTaskExclusion;
      population?: CollectionTaskListResult["population"];
    }
  ): Promise<CollectionTaskListResult> {
    const merged = await stampAndMergeFollowUps(agingTasks, tenantIdsFromOpts(opts.tenantId), opts.scope);
    const tasks = filterCollectionTasks(merged, opts.filters || {});
    const agingCount = agingTasks.length;
    const populationCount = extras && extras.population ? Number(extras.population.invoiceCount) || 0 : 0;
    let source: CollectionTaskListResult["source"] = "empty";
    if (agingCount || populationCount) source = "ar-aging";
    else if (merged.length) source = "follow-up";
    const unavailable = extras && extras.agingUnavailable ? true : undefined;
    return {
      tasks: tasks,
      summary: summarizeCollectionTasks(tasks),
      source: source,
      note:
        COLLECTIONS_TASK_NOTE +
        (unavailable ? AGING_UNAVAILABLE_NOTE : asExclusionNote(extras && extras.exclusion)),
      agingUnavailable: unavailable,
      error: extras && extras.error ? extras.error : undefined,
      exclusion: extras && extras.exclusion,
      population: extras && extras.population,
    };
  }

  function countsFromBook(book: EligibleInvoicePopulation) {
    return {
      invoiceCount: book.totals.invoiceCount,
      customerCount: book.totals.customerCount,
      balance: book.totals.balance,
    };
  }

  try {
    // Coder 1 contract — import from eligibleInvoices.ts only. No second open-AR query.
    const book: EligibleInvoiceLoadResult = await loadEligibleInvoicePopulation({
      companyTag: opts.companyTag,
      tenantTags: opts.tenantTags,
      scope: opts.scope,
    });
    if (book.error) {
      return await withFollowUps([], { agingUnavailable: true, error: book.error });
    }
    const projected = tasksFromEligibleInvoices(book.invoices, collectionTaskIdCombined(opts.scope));
    return await withFollowUps(projected.tasks, {
      exclusion: projected.exclusion,
      population: countsFromBook(book),
    });
  } catch (e) {
    const message = loggedGenericError(e, "Failed to load eligible open AR invoices.", "loadCollectionTasks");
    try {
      const merged = await stampAndMergeFollowUps([], tenantIdsFromOpts(opts.tenantId), opts.scope);
      const tasks = filterCollectionTasks(merged, opts.filters || {});
      return {
        tasks: tasks,
        summary: summarizeCollectionTasks(tasks),
        source: merged.length ? "follow-up" : "empty",
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
        agingUnavailable: true,
        error: message,
      };
    } catch {
      return {
        ...empty,
        agingUnavailable: true,
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
        error: message,
      };
    }
  }
}
