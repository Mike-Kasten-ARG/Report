# Collections · Invoices exceeding promise

Master-only KPI and worklist. No payment posting. No Hermes changes. No `ADD COLUMN` on `nte_*`.

## Route

| Surface | Path |
|---|---|
| Page (nav: **Exceeding promise**) | `/collections/over-promise` |
| API | `GET /api/collections/over-promise` |
| Manager-strip KPI | Homepage / Task List / this page → cell **Exceeding promise** |
| Production | https://web-app-data.vercel.app/collections/over-promise |

Master session + selected tenant (same gate as other Collections routes). Query `?q=` filters customer name, customer #, or invoice #.

## What “exceeds promise” means

A **customer** is on the list when:

1. They have at least one **non-kept** row in `public.collection_promises` (status open or broken, including open past `follow_up_at`; kept and cancelled do not count), and
2. **Open AR** for that customer (same `nte_accounting_open_ar` aging book as Homepage / Letters, `balance > 0`) is **greater than** the sum of those non-kept promise amounts.

```
excess = open AR − promised $
include when excess > 0
```

- **Promised $** = sum of the customer’s non-kept PTP amounts (invoice-tagged and customer-level / empty `invoice_ids`).
- **Open $** = sum of that customer’s open AR invoices.
- **Follow-up / promise date** = earliest `follow_up_at` among those non-kept promises.
- Nested **invoice(s)** are the open AR rows that make up Open $.

Invoice-grain `rows` are still returned for tagged PTPs (`promise.invoiceIds[]`): an invoice is over-promise when its open $ exceeds the sum of non-kept promises that list that invoice id. The KPI and page list use the **customer** grain above.

## KPI strip

On `/collections/over-promise`: invoices, customers, open $, promised $, excess.

On the shared manager strip (Homepage + Task List): **Exceeding promise** = invoice count, note = excess $, drills to `/collections/over-promise`.

Ask Mike `get_collections_kpis` quotes the same strip field (`exceedingPromise`).

## Sources (reuse only)

- `public.collection_promises` via `listPromises` (Coder 5 store — same as `GET /api/collections/promises`)
- `public.nte_accounting_open_ar` (+ optional `nte_invoice_h` name) — read-only, tenant-scoped

No new app table. Owner DDL is not required unless `collection_promises` is missing (existing Coder 5 pack).
