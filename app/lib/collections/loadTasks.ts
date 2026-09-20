import { mergeFollowUpTasks } from "./createTask";
import { applyFollowUps } from "./followUp";
import { loadFollowUpRows } from "./followUpStore";
import { tasksFromEligibleInvoices, type EligibleTaskExclusion } from "./eligibleInvoices";
import { loadEligibleOpenArInvoices } from "./loadEligibleInvoices";
import {
  COLLECTIONS_TASK_NOTE,
  filterCollectionTasks,
  summarizeCollectionTasks,
  type CollectionTask,
  type CollectionTaskFilters,
  type CollectionTaskSummary,
} from "./tasks";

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
  const rows = await loadFollowUpRows(id);
  const byTaskId: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) byTaskId[rows[i].taskId] = rows[i].followUpAt;
  const stamped = applyFollowUps(agingTasks, byTaskId);
  return mergeFollowUpTasks(stamped, rows);
}

export async function loadCollectionTasks(opts: {
  companyTag: string;
  tenantId?: string;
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
    const merged = await stampAndMergeFollowUps(agingTasks, opts.tenantId);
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

  try {
    // Coder 1 shared population — do not add a second open-AR query here.
    const loaded = await loadEligibleOpenArInvoices({ companyTag: String(opts.companyTag || "") });
    if (loaded.error) {
      return await withFollowUps([], { agingUnavailable: true, error: loaded.error });
    }
    const projected = tasksFromEligibleInvoices(loaded.invoices);
    return await withFollowUps(projected.tasks, {
      exclusion: projected.exclusion,
      population: {
        invoiceCount: projected.population.invoiceCount,
        customerCount: projected.population.customerCount,
        balance: projected.population.balance,
      },
    });
  } catch (e) {
    const message = e instanceof Error && e.message ? e.message : "Failed to load eligible open AR invoices.";
    try {
      const merged = await stampAndMergeFollowUps([], opts.tenantId);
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
