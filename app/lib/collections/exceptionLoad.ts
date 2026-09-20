/**
 * Server-side read of GET /api/collections/exceptions/summary (#329).
 * Same loadExceptionSummaries the route calls — no HTTP self-fetch and
 * no collection_exceptions writes.
 */

import { openExceptionRows } from "./exceptionContract";
import {
  emptyCollectorExceptionBook,
  parseExceptionSummaryPayload,
  type CollectorExceptionBook,
} from "./exceptionConsume";
import { loadExceptionSummaries } from "./exceptionStore";

export type { CollectorExceptionBook };

export async function loadCollectorExceptionBook(tenantId: string): Promise<CollectorExceptionBook> {
  const id = String(tenantId || "").trim();
  if (!id) return emptyCollectorExceptionBook();
  const data = await loadExceptionSummaries(id);
  return parseExceptionSummaryPayload({
    customers: data.customers,
    byCustomerId: data.byCustomerId,
    openExceptions: openExceptionRows(data.openExceptions),
    counts: data.counts,
  });
}
