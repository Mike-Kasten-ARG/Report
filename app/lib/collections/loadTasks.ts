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
import {
  COLLECTIONS_TASK_NOTE,
  filterCollectionTasks,
  summarizeCollectionTasks,
  type CollectionTask,
  type CollectionTaskFilters,
  type CollectionTaskSummary,
} from "./tasks";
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

async function stampAndMergeFollowUps(agingTasks: CollectionTask[], tenantId?: string): Promise<CollectionTask[]> {
  const id = String(tenantId || "").trim();
  if (!id) return agingTasks;
  const [rows, owners] = await Promise.all([loadFollowUpRows(id), loadAssignmentMap(id)]);
  const byTaskId: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) byTaskId[rows[i].taskId] = rows[i].followUpAt;
  const stamped = applyFollowUps(agingTasks, byTaskId);
  return applyOwnersToTasks(mergeFollowUpTasks(stamped, rows), owners);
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
    const merged = await stampAndMergeFollowUps(
      agingTasks,
      Array.isArray(opts.tenantId) ? opts.tenantId[0] : opts.tenantId
    );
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
    const projected = tasksFromEligibleInvoices(book.invoices);
    return await withFollowUps(projected.tasks, {
      exclusion: projected.exclusion,
      population: countsFromBook(book),
    });
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "Failed to load eligible open AR invoices.";
    try {
      const merged = await stampAndMergeFollowUps(
        [],
        Array.isArray(opts.tenantId) ? opts.tenantId[0] : opts.tenantId
      );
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
