# Collections · Disputes and exceptions

Collectors mark invoices or customers with disputes and exceptions that are **not** treated as a normal late payment. Promise-to-pay writes stay on `collection_promises`. This slice owns `collection_exceptions` only.

## Types

`invoice_dispute` · `short_pay` · `unapplied_cash` · `missing_pod` · `pricing` · `tax` · `account_hold`

## Status

`open` · `in_review` · `resolved` · `cancelled`

Aliases: pending → open; review / in-review → in_review; clear / closed → resolved.

Active (`open` + `in_review`) set `excludeFromAging` and `excludeFromChase` on the row.

## Surfaces

| Surface | Path |
|---|---|
| Customer context (Notes / Letters drawer) | `/collections/notes` and Letters customer drawer |
| List / create | `GET` / `POST /api/collections/exceptions` |
| Update / resolve / clear | `PATCH /api/collections/exceptions/:id` |
| Coder 5 summary | `GET /api/collections/exceptions/summary` |
| Context | `GET /api/collections/context?customerId=` |

History is `collection_notes` with `note_type = exception_note`. No second notes store.

## Coder 1 — aging / chase / late-payment population

**Read only.** Do not dual-write aging loaders, eligible-invoice SQL, or `nte_*`.

| Read | Source |
|---|---|
| Open / in-review rows | `GET /api/collections/exceptions?active=true` |
| Per-invoice flag | `agingFlagForInvoice(invoice, exceptions)` in `exceptionContract.ts` |
| Drop excluded invoices | `agingInvoicesWithoutExceptions(invoices, exceptions)` |
| Customer flag | `excludeFromAging` / `excludeFromChase` on context and summary |

[PR #323](https://github.com/MCubed-BI/WebAppData/pull/323) (`loadEligibleInvoicePopulation({ companyTag })`, tip `a3a3d89`) is on main. Consume that book; do not dual-write or edit the loader:

```ts
import { loadEligibleInvoicePopulation } from "./eligibleInvoices";
import { applyExceptionsToEligiblePopulation } from "./exceptionContract";

const book = await loadEligibleInvoicePopulation({ companyTag });
const flagged = applyExceptionsToEligiblePopulation(book, exceptions);
```

`exceptionEligible.ts` probe-and-imports `loadEligibleInvoicePopulation` and degrades if the module is missing. Do not fork a second open-AR query. Open / in-review exceptions are excluded or flagged — they are not treated as normal late payment against the eligible population.

Empty: no open exceptions → `excludeFromAging` is false; the invoice stays in the normal aging population.

## Coder 5 — collector ownership

**Read only.** Same shape as PTP `#326` summary / broken.

| Read | Source |
|---|---|
| Counts, by customer | `GET /api/collections/exceptions/summary` → `customers`, `byCustomerId`, `counts` |
| Open worklist | `openExceptions[]` |
| Types | `app/lib/collections/exceptionContract.ts` |

Do not write `collection_exceptions`, assignment tables, or queue chrome from that lane.

## Owner SQL

[`app/lib/collections/exceptions.sql`](../app/lib/collections/exceptions.sql) and the exceptions section of [`owner-setup.sql`](../app/lib/collections/owner-setup.sql). Probe first, then `CREATE IF NOT EXISTS`. App CREATE omits the `tenants` FK (`authenticator` has no REFERENCES). Owner SQL still adds it. Optional columns (`notes`, `amount`, `resolved_at`, `resolved_by`) degrade if missing. No `NTE_*` DDL.

Production (`steep-mode-39006779` / `production` / `neondb`): owner extras applied **2026-09-20** — table + GRANTs present.
