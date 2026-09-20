/**
 * Server-side read of the published PTP contract (#326).
 *
 * Same store functions the GET routes call — no HTTP self-fetch and no
 * PTP writes. Dual-write of collection_promises is Coder 3's lane.
 */

import { brokenPtpRows, toPtpRow } from "./ptpContract";
import {
  emptyCollectorPtpBook,
  parseBrokenPromisesPayload,
  parsePtpHistoryPayload,
  parsePtpSummaryPayload,
  type CollectorPtpBook,
} from "./ptpConsume";
import { listNotes, listPromises, loadPromiseSummaries } from "./store";
import type { CollectionsPtpHistoryRow } from "./ptpContract";

export type { CollectorPtpBook };

export async function loadCollectorPtpBook(tenantId: string): Promise<CollectorPtpBook> {
  const id = String(tenantId || "").trim();
  if (!id) return emptyCollectorPtpBook();
  const [promises, brokenRows, summary] = await Promise.all([
    listPromises(id, { limit: 5000 }),
    listPromises(id, { broken: true, limit: 5000 }),
    loadPromiseSummaries(id),
  ]);
  const parsedSummary = parsePtpSummaryPayload(summary);
  return {
    summaries: parsedSummary.customers,
    byCustomerId: parsedSummary.byCustomerId,
    promises: promises.map(function (row) {
      return toPtpRow(row);
    }),
    brokenPromises: parseBrokenPromisesPayload({
      promises: brokenRows,
      brokenPromises: brokenPtpRows(brokenRows),
    }),
    history: [],
  };
}

/** GET /api/collections/promises?customerId= history[] — promise notes only. */
export async function loadCollectorPtpHistory(tenantId: string, customerId: string): Promise<CollectionsPtpHistoryRow[]> {
  const notes = await listNotes(tenantId, { customerId: customerId, noteType: "promise_note", limit: 80 });
  return parsePtpHistoryPayload({ history: notes });
}
