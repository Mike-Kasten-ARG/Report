# Import health Watch leftovers: 394015 / 394296

**Verdict: UNBLOCK (Inform extract). Do not clear Watch in app code.**

Tenant `yb` (askmike.tools). Pair `ar-invoice-headers` in `app/lib/importRecon.ts` after #271 (`OA*` excluded, left dates aligned to the first dense `nte_invoice_h` month). In-window non-OA orphans remain **exactly these two keys**.

No `NTE_*` ALTER. No BI/CRM product-state or dollar-control change. This memo is evidence only.

## Why Watch is still correct

The join is exact-trim `invoice_num` (`NULLIF(TRIM(col::text), '')`) plus `TRIM(tenant_id) = 'yb'`. Both keys are on `nte_accounting_open_ar` and **absent** from `nte_invoice_h` and `nte_invoice_d`. That is a landed-extract miss, not a recon join bug.

Clearing Watch would require a justified document-type exclusion. Credits are **not** that exclusion: 207 of 244 credit-balance AR rows already have headers, including same-customer / same-day neighbors.

## The two keys (open AR, yb, cust `0007787` HoneyVolt)

| invoice_num | invoice_date | total / balance | cust_po | slsmn / branch | on `nte_invoice_h` | on `nte_invoice_d` |
|---|---|---|---|---|---|---|
| 394015 | 09/01/2026 | −47.07 / −47.07 | 217 Brewers Bd | H / 01 | no | no (0 lines) |
| 394296 | 09/03/2026 | −7,188.23 / −7,188.23 | \*PO-02586\* | H / 01 | no | no (0 lines) |

Neither key is on `nte_accounting_invoice_paid` or `nte_accounting_payments_ar`. Full credit still open.

## Neighbors that did land

- **394000–394013:** 13 of 14 numeric headers exist (only 394007 missing, and it has **no** open AR). Same-day credit **394013** (−158.10) is on headers. Same-day credit **394002** (−41.64) is on headers.
- **Same customer credit that landed:** 393962 (−781.31, 08/31/2026, `cust_po=CREDIT`) is on `nte_invoice_h` **and** has 1 detail line.
- **Same customer debits around the hole:** 394240, 394240A, 394295, 394622, … are on headers.
- **Immediate numeric neighbors of 394296:** 394295 (same customer debit, 09/08) and 394297 (09/03) are on headers.
- **Same POs already extracted as invoices / open orders:**
  - `217 Brewers Bd` → SO 393165 plus headers 393165 / 393165A / 393165B
  - `*PO-02586*` → SO 392737 plus headers 392737 / 392737A / 392737B (including 09/11)

Header extract is dense through mid-September 2026 (129 headers on 09/01, 120 on 09/03, 13 credit headers on 09/01). `order_type` is blank on almost every header (only `WW` appears elsewhere) — there is no warehouse doc-type column that would justify dropping these two.

## Extract path in this repo (consumer only)

WebAppData does **not** own the Inform job. It reads landed `nte_*` and classifies freshness from `loaded_at` / optional watermark tables.

| table | yb `loaded_at` (last full land) | yb rows |
|---|---|---|
| `nte_accounting_open_ar` | 2026-09-19 02:00:03Z | both leftovers present |
| `nte_invoice_d` | 2026-09-19 02:00:15Z | leftovers absent |
| `nte_invoice_h` | 2026-09-19 02:00:40Z (67,256 rows, one stamp) | leftovers absent |
| `nte_so_h` | 2026-09-19 02:00:54Z | parent POs present |

No `etl_*` / `sync_log` / watermark table exists on the BI warehouse (`steep-mode-39006779`). Last-success is inferred from `loaded_at`. Invoice header and line extracts ran **after** open AR the same night and still omitted these keys — not a watermark lag.

#271 already scoped recon so OA* and pre-dense-month aging no longer paint AR as a gap. The leftover Watch is the two in-window credits.

## Unblock (Inform owner)

1. In Inform, open invoice **394015** and **394296** for company/customer `0007787` (HoneyVolt). Confirm they exist on the sales invoice header file (same number series as 394013 / 394297).
2. Re-extract **invoice headers and lines** for those two keys into `public.nte_invoice_h` / `public.nte_invoice_d` (tenant `yb`). A 2026-09-01..09-03 window re-pull is enough if the job does not filter credits / header-only / zero-line docs.
3. If Inform source has **no** invoice-header row for either key, the hole is on the Inform invoice file (AR-only credit document), not the Neon load — fix or document that source filter; do not hide it in Import health.
4. After the next successful land, Import health `ar-invoice-headers` should go **ok** (in-window non-OA orphan count = 0). No app PR required for that.

Do **not** exclude negative `balance` / `total_amount` in `importRecon.ts`. That would hide a real miss while same-day credits continue to land.
