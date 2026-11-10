/**
 * Letters Find-customer search: summary cards and empty copy follow the same
 * customer list the worklist shows (COL-03).
 *
 * Customers already used filtered.length. Invoices / Open balance used to stay
 * on whole-book fetch totals, so a name search left 4,922 / $8.18M on screen
 * while the list shrank. Empty search copy was the empty-book line.
 */

export type LetterSearchCards = {
  customerCount: number;
  invoiceCount: number;
  balance: number;
  searchActive: boolean;
};

export function letterSearchQuery(query: string | null | undefined): string {
  return String(query == null ? "" : query).trim();
}

export function letterSearchIsActive(query: string | null | undefined): boolean {
  return letterSearchQuery(query).length > 0;
}

export function filterLetterCustomers<T extends { id: string; name: string }>(
  customers: T[],
  query: string | null | undefined
): T[] {
  const q = letterSearchQuery(query).toLowerCase();
  if (!q) return customers;
  return customers.filter(function (customer) {
    return customer.name.toLowerCase().indexOf(q) >= 0 || customer.id.toLowerCase().indexOf(q) >= 0;
  });
}

export function sumLetterCustomerCards(customers: Array<{ invoiceCount?: number; balance?: number }>): {
  invoiceCount: number;
  balance: number;
} {
  let invoiceCount = 0;
  let balance = 0;
  for (let i = 0; i < customers.length; i++) {
    invoiceCount += Number(customers[i].invoiceCount) || 0;
    const dollars = Number(customers[i].balance);
    balance += Number.isFinite(dollars) ? dollars : 0;
  }
  return { invoiceCount: invoiceCount, balance: balance };
}

/** Cards: filtered customers when Find customer is active; whole-book totals otherwise. */
export function letterSearchCards(opts: {
  query: string | null | undefined;
  filtered: Array<{ invoiceCount?: number; balance?: number }>;
  bookInvoiceCount: number;
  bookBalance: number;
}): LetterSearchCards {
  const searchActive = letterSearchIsActive(opts.query);
  if (!searchActive) {
    return {
      customerCount: opts.filtered.length,
      invoiceCount: Number(opts.bookInvoiceCount) || 0,
      balance: Number(opts.bookBalance) || 0,
      searchActive: false,
    };
  }
  const summed = sumLetterCustomerCards(opts.filtered);
  return {
    customerCount: opts.filtered.length,
    invoiceCount: summed.invoiceCount,
    balance: summed.balance,
    searchActive: true,
  };
}

export const LETTER_SEARCH_EMPTY_MATCH = "No matching customers or invoices.";

/** Empty-book copy stays on a true empty book. A miss on Find customer is a search miss. */
export function letterSearchEmptyCopy(opts: { query: string | null | undefined; bucketLabel: string }): string {
  if (letterSearchIsActive(opts.query)) return LETTER_SEARCH_EMPTY_MATCH;
  const bucket = String(opts.bucketLabel || "All aging").toLowerCase();
  return (
    "No open invoices in " +
    bucket +
    ". Create a follow-up task with a customer # and date — aging buckets are not required."
  );
}
