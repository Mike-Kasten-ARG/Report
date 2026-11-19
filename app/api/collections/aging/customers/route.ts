import { respondAgingCustomers } from "../../../../lib/collections/agingApi";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Alias of GET /api/collections/aging/:bucket */
export async function GET(request: Request) {
  try {
    return await respondAgingCustomers(request);
  } catch (e: any) {
    return internalErrorResponse(e, 'collections/aging/customers');
  }
}
