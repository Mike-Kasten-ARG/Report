import type { CollectionsBucket } from "./buckets";
import { letterCustomersFromEligible } from "./eligibleInvoices";
import { type LetterInvoicesPayload } from "./invoiceShape";
import { loadEligibleOpenArInvoices } from "./loadEligibleInvoices";

export async function loadLetterCustomersByBucket(opts: {
  companyTag: string | null;
  bucket: CollectionsBucket | null;
  lite?: boolean;
}): Promise<LetterInvoicesPayload> {
  const loaded = await loadEligibleOpenArInvoices({ companyTag: String(opts.companyTag || "") });
  if (loaded.error) throw new Error(loaded.error);
  const grouped = letterCustomersFromEligible(loaded.invoices, opts.bucket);
  return {
    bucket: opts.bucket,
    source: loaded.invoices.length ? "eligible-open-ar" : "empty",
    customers: grouped.customers,
    invoiceCount: grouped.invoiceCount,
    balance: grouped.balance,
    truncated: false,
    lite: false,
  };
}
