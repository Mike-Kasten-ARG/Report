/**
 * Collector desk payload: assignment + Task List + read-only PTP outcomes.
 * Consumes Coder 3 PTP (#326) — does not write collection_promises.
 */

import {
  applyOwnersToTasks,
  assignmentMap,
  brokenPromisesForOwner,
  collectorActivityFromSources,
  ownerMatchesFilter,
  parseOwnerFilter,
  summarizeCollectorDesks,
  type CollectorActivity,
  type CollectorBrokenPromise,
  type CollectorChoice,
  type CollectorDesk,
} from "./assignment";
import { listAssignmentHistory, listAssignments, loadCollectorRoster } from "./assignmentStore";
import { listLetterHistory } from "./letterAssign";
import { LETTER_HISTORY_LIMIT_MAX } from "./letterHistory";
import { loadCollectionTasks } from "./loadTasks";
import { loadCollectorPtpBook, loadCollectorPtpHistory } from "./ptpLoad";
import { listNotes } from "./store";
import type { CollectionTask } from "./tasks";

export type CollectorsDeskPayload = {
  field: "owner";
  owner: string;
  roster: CollectorChoice[];
  collectors: CollectorDesk[];
  unassigned: CollectorDesk;
  totals: CollectorDesk;
  queue: CollectionTask[];
  brokenPromises: CollectorBrokenPromise[];
  activity: CollectorActivity[];
  note: string | null;
};

export async function loadCollectorsDesk(opts: {
  companyTag: string;
  tenantId: string;
  username?: string | null;
  owner?: string | null;
}): Promise<CollectorsDeskPayload> {
  const tenantId = String(opts.tenantId || "").trim();
  const owner = parseOwnerFilter(opts.owner);
  const [taskResult, assignments, roster, ptp, notes, letters, history] = await Promise.all([
    loadCollectionTasks({
      companyTag: String(opts.companyTag || ""),
      tenantId: tenantId,
    }),
    listAssignments(tenantId).catch(function () {
      return [];
    }),
    loadCollectorRoster({ tenantId: tenantId, currentUsername: opts.username }).catch(function () {
      return [] as CollectorChoice[];
    }),
    loadCollectorPtpBook(tenantId).catch(function () {
      return {
        summaries: [],
        byCustomerId: {},
        promises: [],
        brokenPromises: [],
        history: [],
      };
    }),
    listNotes(tenantId, { limit: 80 }).catch(function () {
      return [];
    }),
    listLetterHistory({
      tenantId: tenantId,
      filters: {
        customerId: null,
        invoiceId: null,
        letterTypeId: null,
        action: null,
        from: null,
        to: null,
        limit: Math.min(80, LETTER_HISTORY_LIMIT_MAX),
      },
    }).catch(function () {
      return [];
    }),
    listAssignmentHistory(tenantId, { owner: owner || null, limit: 80 }).catch(function () {
      return [];
    }),
  ]);

  const byCustomer = assignmentMap(assignments);
  const owned = applyOwnersToTasks(taskResult.tasks, byCustomer);
  const desks = summarizeCollectorDesks({
    tasks: owned,
    roster: roster,
    promises: ptp.promises,
    summaries: ptp.summaries,
  });
  const queue = owner
    ? owned.filter(function (task) {
        return ownerMatchesFilter(task.owner, owner);
      })
    : owned.slice(0, 40);

  let ptpHistory = ptp.history;
  if (owner && queue.length && queue.length <= 8) {
    const extra: typeof ptpHistory = [];
    for (let i = 0; i < queue.length; i++) {
      try {
        const rows = await loadCollectorPtpHistory(tenantId, queue[i].customerKey);
        for (let j = 0; j < rows.length; j++) extra.push(rows[j]);
      } catch {
        // History is optional; broken list and notes still show.
      }
    }
    ptpHistory = extra;
  }

  return {
    field: "owner",
    owner: owner,
    roster: roster,
    collectors: desks.collectors,
    unassigned: desks.unassigned,
    totals: desks.totals,
    queue: queue,
    brokenPromises: brokenPromisesForOwner(ptp.brokenPromises, byCustomer, owner),
    activity: collectorActivityFromSources({
      assignments: history,
      notes: notes.concat(
        ptpHistory.map(function (row) {
          return {
            customerId: row.customerId,
            customerName: row.customerId,
            noteType: row.noteType,
            body: row.body,
            createdBy: row.createdBy,
            createdAt: row.createdAt,
          };
        })
      ),
      letters: letters.map(function (row) {
        return {
          action: row.action,
          when: row.when,
          customerId: row.customerId,
          user: { username: row.user && row.user.username },
          template: { name: row.template && row.template.name },
        };
      }),
      promises: ptp.promises,
      ownerByCustomer: byCustomer,
      ownerFilter: owner,
      limit: 40,
    }),
    note: null,
  };
}
