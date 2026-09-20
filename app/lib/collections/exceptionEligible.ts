/**
 * Soft-coord Coder 1 eligible-invoice population (#323 tip a3a3d89, now on main).
 *
 * Consume only:
 *   import { loadEligibleInvoicePopulation } from "./eligibleInvoices"
 *   const book = await loadEligibleInvoicePopulation({ companyTag })
 *
 * Probe-and-import so this lane never statically binds the Coder 1 loader.
 * Degrade if the module is missing. Do not edit eligibleInvoices.ts /
 * loadEligibleInvoices.ts and do not run a second open-AR query.
 */

import type { CollectionException } from "./types";
import { excludeInvoicesByExceptions, flagInvoiceForExceptions, type ExceptionAgingFlag } from "./exceptionWorkflow";

export const COLLECTIONS_ELIGIBLE_POPULATION_EXPORT = "loadEligibleInvoicePopulation";

export const MISSING_ELIGIBLE_POPULATION_NOTE =
  "Coder 1 eligible-invoice population is not on this tree yet. Exception flags still apply to any invoice book you already have. When app/lib/collections/eligibleInvoices.ts lands, call loadEligibleInvoicePopulation({ companyTag }) and pass the book through applyExceptionsToEligiblePopulation.";

export type EligibleInvoiceLike = {
  invoiceNum?: string | null;
  customerKey?: string;
  customerId?: string;
  balance?: number;
};

export type EligiblePopulationLike<T extends EligibleInvoiceLike = EligibleInvoiceLike> = {
  invoices?: T[];
  source?: string;
  note?: string;
  asOf?: string | null;
};

export type ExceptionFlaggedInvoice<T extends EligibleInvoiceLike = EligibleInvoiceLike> = T & ExceptionAgingFlag;

export type ExceptionEligibleBook<T extends EligibleInvoiceLike = EligibleInvoiceLike> = {
  available: boolean;
  source: string;
  invoices: ExceptionFlaggedInvoice<T>[];
  remaining: ExceptionFlaggedInvoice<T>[];
  excluded: ExceptionFlaggedInvoice<T>[];
  totals: {
    invoiceCount: number;
    remainingCount: number;
    excludedCount: number;
    remainingBalance: number;
    excludedBalance: number;
  };
  note: string;
  asOf: string | null;
};

function money(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sumBalance<T extends EligibleInvoiceLike>(rows: T[]): number {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += money(rows[i].balance);
  return total;
}

/** Pure hook: flag / exclude Coder 1's book. Does not load open AR. */
export function applyExceptionsToEligiblePopulation<T extends EligibleInvoiceLike>(
  population: EligiblePopulationLike<T> | null | undefined,
  exceptions: CollectionException[]
): ExceptionEligibleBook<T> {
  const invoices = population && Array.isArray(population.invoices) ? population.invoices : [];
  const flagged: ExceptionFlaggedInvoice<T>[] = [];
  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];
    flagged.push({ ...invoice, ...flagInvoiceForExceptions(invoice, exceptions) });
  }
  const remaining: ExceptionFlaggedInvoice<T>[] = [];
  const excluded: ExceptionFlaggedInvoice<T>[] = [];
  for (let j = 0; j < flagged.length; j++) {
    if (flagged[j].excludeFromAging) excluded.push(flagged[j]);
    else remaining.push(flagged[j]);
  }
  return {
    available: true,
    source: (population && population.source) || "eligible-open-ar",
    invoices: flagged,
    remaining: remaining,
    excluded: excluded,
    totals: {
      invoiceCount: flagged.length,
      remainingCount: remaining.length,
      excludedCount: excluded.length,
      remainingBalance: sumBalance(remaining),
      excludedBalance: sumBalance(excluded),
    },
    note:
      "Open disputes and exceptions are excluded or flagged. They are not treated as normal late payment against the eligible population.",
    asOf: population && population.asOf ? population.asOf : null,
  };
}

type EligibleLoader = (opts: { companyTag: string }) => Promise<EligiblePopulationLike>;

/**
 * Dynamic import so `next build` still typechecks when #323 is not on main.
 * Path is concatenated so the bundler cannot statically require the missing file.
 */
export async function importEligibleInvoicePopulation(): Promise<EligibleLoader | null> {
  try {
    const rel = "./eligible" + "Invoices";
    const mod = (await import(rel)) as {
      loadEligibleInvoicePopulation?: EligibleLoader;
      loadEligibleOpenArInvoices?: EligibleLoader;
    };
    if (typeof mod.loadEligibleInvoicePopulation === "function") return mod.loadEligibleInvoicePopulation;
    if (typeof mod.loadEligibleOpenArInvoices === "function") return mod.loadEligibleOpenArInvoices;
    return null;
  } catch {
    return null;
  }
}

export async function loadEligiblePopulationWithExceptions(opts: {
  companyTag: string;
  tenantId: string;
}): Promise<ExceptionEligibleBook> {
  const loader = await importEligibleInvoicePopulation();
  if (!loader) {
    return {
      available: false,
      source: "exceptions-only",
      invoices: [],
      remaining: [],
      excluded: [],
      totals: { invoiceCount: 0, remainingCount: 0, excludedCount: 0, remainingBalance: 0, excludedBalance: 0 },
      note: MISSING_ELIGIBLE_POPULATION_NOTE,
      asOf: null,
    };
  }
  const book = await loader({ companyTag: String(opts.companyTag || "") });
  const store = (await import("./exceptionStore")) as {
    listExceptions: (tenantId: string, filters?: { active?: boolean; limit?: number }) => Promise<CollectionException[]>;
  };
  const exceptions = await store.listExceptions(opts.tenantId, { active: true, limit: 5000 });
  const applied = applyExceptionsToEligiblePopulation(book, exceptions);
  applied.available = true;
  return applied;
}

export function remainingEligibleAfterExceptions<T extends EligibleInvoiceLike>(
  invoices: T[],
  exceptions: CollectionException[]
): T[] {
  return excludeInvoicesByExceptions(invoices, exceptions);
}
