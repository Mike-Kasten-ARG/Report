import { NextResponse } from "next/server";
import { demoJson } from "../../../../lib/demo/session";
import { requireApiTenant } from "../../../../lib/auth/sessionTenant";
import {
  agingLiteFromSearch,
  buildAgingSummary,
  parseAgingBucketParam,
  type CollectionsAgingCustomer,
} from "../../../../lib/collections/aging";
import {
  COLLECTIONS_AGING_LITE_INVOICE_MAX,
  loadCollectionsAgingBucket,
  loadOpenArAgingInvoices,
} from "../../../../lib/collections/loadAging";
import {
  groupInvoicesByCustomer,
  type LetterCustomer,
  type LetterInvoice,
  type LetterInvoicesPayload,
} from "../../../../lib/collections/invoiceShape";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function letterInvoiceFromAging(customer: CollectionsAgingCustomer): LetterInvoice[] {
  const out: LetterInvoice[] = [];
  for (let i = 0; i < customer.invoices.length; i++) {
    const invoice = customer.invoices[i];
    out.push({
      id: invoice.invoiceNum,
      invoiceNum: invoice.invoiceNum,
      customerId: invoice.customerKey,
      customerName: invoice.customerName,
      branch: invoice.branch,
      dueDate: invoice.dueDate,
      invoiceDate: invoice.invoiceDate,
      balance: invoice.balance,
      bucket: invoice.bucketId,
      daysPastDue: invoice.daysPastDue,
      status: invoice.overdue ? "Overdue" : "Open",
    });
  }
  return out;
}

function letterCustomersFromAging(customers: CollectionsAgingCustomer[]): LetterCustomer[] {
  const out: LetterCustomer[] = [];
  for (let i = 0; i < customers.length; i++) {
    const customer = customers[i];
    const invoices = letterInvoiceFromAging(customer);
    out.push({
      id: customer.customerKey,
      name: customer.customerName,
      invoiceCount: invoices.length || customer.invoiceCount,
      balance: customer.balance,
      invoices: invoices,
    });
  }
  return out;
}

/**
 * Letters worklist. Static path so `/api/collections/aging/invoices` is NOT captured
 * by `/api/collections/aging/[bucket]` (which used to 400 or load the full AR book).
 * Lite/core by default: SQL-filter one bucket, skip invoice_h join, cap rows.
 */
export async function GET(request: Request) {
  try {
    const scoped = await requireApiTenant(request);
    if (!scoped.ok) return scoped.response;
    const { searchParams } = new URL(request.url);
    const bucket = parseAgingBucketParam(searchParams.get("bucket") || searchParams.get("aging"));
    const lite = agingLiteFromSearch(searchParams);
    const companyTag = String(scoped.companyTag || "");
    if (bucket) {
      const detail = await loadCollectionsAgingBucket({
        companyTag: companyTag,
        bucket: bucket,
        lite: lite,
        filters: {
          q: searchParams.get("q") || "",
          customer: searchParams.get("customer") || "",
        },
      });
      const customers = letterCustomersFromAging(detail.customers);
      const payload: LetterInvoicesPayload = {
        bucket: bucket,
        source: "aging-invoices",
        customers: customers,
        invoiceCount: detail.totals.invoiceCount,
        balance: detail.totals.balance,
      };
      return demoJson({
        ...payload,
        lite: lite,
        truncated: detail.truncated,
        asOf: detail.asOf,
      });
    }
    const loaded = await loadOpenArAgingInvoices({
      companyTag: companyTag,
      lite: lite,
      limit: lite ? COLLECTIONS_AGING_LITE_INVOICE_MAX : undefined,
    });
    const customers = groupInvoicesByCustomer(
      loaded.invoices.map(function (invoice) {
        return {
          id: invoice.invoiceNum,
          invoiceNum: invoice.invoiceNum,
          customerId: invoice.customerKey,
          customerName: invoice.customerName,
          branch: invoice.branch,
          dueDate: invoice.dueDate,
          invoiceDate: invoice.invoiceDate,
          balance: invoice.balance,
          bucket: invoice.bucketId,
          daysPastDue: invoice.daysPastDue,
          status: invoice.overdue ? "Overdue" : "Open",
        };
      })
    );
    const rolled = buildAgingSummary(loaded.invoices);
    return demoJson({
      bucket: null,
      source: "aging-invoices",
      customers: customers,
      invoiceCount: rolled.totals.invoiceCount,
      balance: rolled.totals.balance,
      lite: lite,
      truncated: loaded.truncated,
      asOf: loaded.asOf,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load aging invoices" }, { status: 500 });
  }
}
