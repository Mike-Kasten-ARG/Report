# Open AR leftovers: deposit-invoice credits (Y&B)

Ask Mike Import Health Watch leftovers after OA / window scoping. These
are **not** a sync-job miss and **not** a regular credit-memo filter.

## Missing rows (present on Open AR, absent on invoice headers/lines)

Tenant `yb`. Loaded on Open AR `2026-09-19 02:00:03Z`. Neighbors in the
same invoice-number sequence landed on `nte_invoice_h` at
`2026-09-19 02:00:40Z`.

| invoice_num | invoice_date | cust_num | shipto   | total / balance | dispute_note_sv |
| --- | --- | --- | --- | ---: | --- |
| 394015 | 09/01/2026 | 0007787 | 00000001 | -$47.07 | Deposit Invoice for S/O 393165 Refund |
| 394296 | 09/03/2026 | 0007787 | 00000001 | -$7,188.23 | Deposit Invoice for S/O 392737 cancelled item |

Sequence holes around them (`394013` then `394017`; `394295` then
`394297`) are the same AR document numbers being consumed without an OE
sales-invoice header.

## Why they did not land

- **Not OA.** Numeric invoice numbers; `#271` already excludes `OA*`.
- **In window.** Dates are 2026-09-01 / 2026-09-03; header extract is
  dense from 2024-01 and includes neighboring Sept 2026 invoices.
- **Not the credit-memo path.** Same-day returns and credits with OE
  lines land (`394013` RETURN, `394002`, `394422` CREDIT, `395227`,
  ~30 other Sept 2026 negatives). Those have `nte_invoice_d` lines.
- **Not a sync hole.** Same overnight load wrote Open AR and invoice
  headers. `394015` / `394296` have **zero** rows on `nte_invoice_h`
  and `nte_invoice_d`.
- **AR-only deposit invoices.** Inform wrote an AR credit (refund /
  cancelled-item deposit) against the original S/O. The sales invoices
  already landed:
  - S/O `393165` → invoice `393165` (08/20, mdse $142.93, misc −$142.93, inv $0)
  - S/O `392737` → invoice `392737` (08/13, $11,883.78, later paid)

Deposit refunds take the next invoice number but never write OE invoice
history, so the sales-invoice extract correctly skips them.

## Recommended Inform action

**Do not add these to the `nte_invoice_h` / `nte_invoice_d` sales
extract.** They have no merchandise lines and would distort Invoice
Dash / 360 sales if treated as invoices.

Leave them on `nte_accounting_open_ar` (Collections / AR aging already
see them). If a later job needs AR-only deposit credits in invoice
history, that is a separate AR document extract — not a change to the
OE invoice job.

## WebAppData

Import Health Open AR recon now excludes `dispute_note_sv ILIKE
'Deposit Invoice%'` in addition to `OA*` and the header-window floor,
so this Watch clears. Regular returns/credits stay in scope.
