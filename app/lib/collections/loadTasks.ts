import { applyOwnersToTasks } from "./assignment";
import { loadAssignmentMap } from "./assignmentStore";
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
  const [rows, owners] = await Promise.all([loadFollowUpRows(id), loadAssignmentMap(id)]);
  const byTaskId: Record<string, string> = {};
  for (let i = 0; i < rows.length; i++) byTaskId[rows[i].taskId] = rows[i].followUpAt;
  const stamped = applyFollowUps(agingTasks, byTaskId);
  return applyOwnersToTasks(mergeFollowUpTasks(stamped, rows), owners);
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
  const AGING_BUDGET_MS = 8000;

  async function withFollowUps(
    agingTasks: CollectionTask[],
    extras?: { agingUnavailable?: boolean; exclusion?: EligibleTaskExclusion; population?: CollectionTaskListResult["population"] }
  ): Promise<CollectionTaskListResult> {
    const merged = await stampAndMergeFollowUps(agingTasks, opts.tenantId);
    const tasks = filterCollectionTasks(merged, opts.filters || {});
    const agingCount = agingTasks.length;
    let source: CollectionTaskListResult["source"] = "empty";
    if (agingCount) source = "ar-aging";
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
      exclusion: extras && extras.exclusion,
      population: extras && extras.population,
    };
  }

  async function loadAgingTasks(): Promise<{
    tasks: CollectionTask[];
    exclusion: EligibleTaskExclusion;
    population: CollectionTaskListResult["population"];
  }> {
    const loaded = await loadEligibleOpenArInvoices({ companyTag: opts.companyTag });
    if (loaded.error) throw new Error(loaded.error);
    const projected = tasksFromEligibleInvoices(loaded.invoices);
    return {
      tasks: projected.tasks,
      exclusion: projected.exclusion,
      population: {
        invoiceCount: projected.population.invoiceCount,
        customerCount: projected.population.customerCount,
        balance: projected.population.balance,
      },
    };
  }

  const followUpsStarted = stampAndMergeFollowUps([], opts.tenantId);
  let agingTimer: ReturnType<typeof setTimeout> | undefined;

  try {
    const aging = await Promise.race([
      loadAgingTasks(),
      new Promise<{ tasks: CollectionTask[]; exclusion: EligibleTaskExclusion; population: CollectionTaskListResult["population"] }>(
        function (_, reject) {
          agingTimer = setTimeout(function () {
            reject(new Error("aging-timeout"));
          }, AGING_BUDGET_MS);
        }
      ),
    ]);
    if (agingTimer) clearTimeout(agingTimer);
    return await withFollowUps(aging.tasks, { exclusion: aging.exclusion, population: aging.population });
  } catch {
    if (agingTimer) clearTimeout(agingTimer);
    try {
      const merged = await followUpsStarted;
      const tasks = filterCollectionTasks(merged, opts.filters || {});
      return {
        tasks: tasks,
        summary: summarizeCollectionTasks(tasks),
        source: merged.length ? "follow-up" : "empty",
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
        agingUnavailable: true,
      };
    } catch {
      return {
        ...empty,
        agingUnavailable: true,
        note: COLLECTIONS_TASK_NOTE + AGING_UNAVAILABLE_NOTE,
      };
    }
  }
}
