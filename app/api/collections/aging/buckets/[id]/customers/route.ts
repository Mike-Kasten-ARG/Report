import { respondAgingCustomers } from "../../../../../../lib/collections/agingApi";
import { internalErrorResponse } from "../../../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: { id: string } };

/** Alias of GET /api/collections/aging/:bucket */
export async function GET(request: Request, ctx: Ctx) {
  try {
    return await respondAgingCustomers(request, ctx.params && ctx.params.id);
  } catch (e: any) {
    return internalErrorResponse(e, 'collections/aging/buckets/id/customers');
  }
}
