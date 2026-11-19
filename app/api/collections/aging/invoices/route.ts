import { demoJson } from "../../../../lib/demo/session";
import { requireApiTenantScope } from "../../../../lib/tenant-scope";
import { buildAgingSummary, filterAgingInvoices, parseAgingBucketParam } from "../../../../lib/collections/aging";
import { letterCustomersFromEligible } from "../../../../lib/collections/eligibleInvoices";
import { loadOpenArAgingInvoices } from "../../../../lib/collections/loadAging";
import { type LetterInvoicesPayload } from "../../../../lib/collections/invoiceShape";
import { internalErrorResponse } from "../../../../lib/http/internalError";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Letters worklist. Static path so `/api/collections/aging/invoices` is NOT captured
 * by `/api/collections/aging/[bucket]`. Same eligible-invoice population as Aging / Task List.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenantScope(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const bucket = parseAgingBucketParam(searchParams.get("bucket") || searchParams.get("aging"));
    const loaded = await loadOpenArAgingInvoices({
      companyTag: scoped.scope.primary.tag,
      tenantTags: scoped.scope.tenantTags,
      scope: scoped.scope,
    });
    if (loaded.error) {
      return internalErrorResponse(loaded.error, "collections/aging/invoices");
    }
    const invoices = filterAgingInvoices(loaded.invoices, {
      q: searchParams.get("q") || "",
      customer: searchParams.get("customer") || "",
    });
    const grouped = letterCustomersFromEligible(invoices, bucket);
    const rolled = buildAgingSummary(invoices);
    const payload: LetterInvoicesPayload = {
      bucket: bucket,
      source: loaded.invoices.length ? "eligible-open-ar" : "empty",
      customers: grouped.customers,
      invoiceCount: grouped.invoiceCount,
      balance: grouped.balance,
    };
    return demoJson({
      ...payload,
      lite: false,
      truncated: false,
      asOf: loaded.asOf,
      population: rolled.totals,
    });
  } catch (e: any) {
    return internalErrorResponse(e, 'collections/aging/invoices');
  }
}
