# Import health Watch leftovers: 394015 / 394296

**Verdict: UNBLOCK. Owner: Hermes Lead. Do not clear Watch in app code.**

Confirmed keys (not typos): **394015** and **394296**.  
Cust **0007787**, shipto **00000001**, tenant **yb**.  
Neon: project `steep-mode-39006779` / db `neondb`.  
Join: `TRIM(nte_accounting_open_ar.invoice_num) = TRIM(nte_invoice_h.invoice_num)` plus `TRIM(tenant_id) = 'yb'`.

#271 already dropped `OA*` and windowed left dates to the first dense `nte_invoice_h` month (2024-01). In-window non-OA leftovers are **exactly these two**.

No `NTE_*` ALTER. No dual product / AR recon code. This memo is the chase record only.

## Why Watch stays

Both keys are on `public.nte_accounting_open_ar` and **absent** from `public.nte_invoice_h` (and `nte_invoice_d`). Exact-trim join. That is a landed Inform miss, not a WebAppData join bug.

Clearing Watch would need a justified document-type exclusion. Credits are **not** that rule: 207 of 244 credit-balance AR rows already have headers, including same-customer and same-day neighbors.

Typo-adjacent AR keys that **do** have headers (so these are not mis-keys): 394105, 394215, 394295.

## The two keys (open AR, yb)

| invoice_num | cust_num | shipto | invoice_date | total / balance | cust_po | on `nte_invoice_h` | on `nte_invoice_d` |
|---|---|---|---|---|---|---|---|
| **394015** | 0007787 | 00000001 | 09/01/2026 | −47.07 / −47.07 | 217 Brewers Bd | no | no |
| **394296** | 0007787 | 00000001 | 09/03/2026 | −7,188.23 / −7,188.23 | \*PO-02586\* | no | no |

Neither key is on `nte_accounting_invoice_paid` or `nte_accounting_payments_ar`.

## Neighbors that landed (so the extract is current)

- **394000–394013** on `nte_invoice_h`: 394000, 394001, 394002 (−41.64), 394003–394006, 394008–394013 (−158.10). Only **394007** is missing, and it has **no** open AR.
- Same customer credit that landed: **393962** (−781.31, 08/31/2026, `cust_po=CREDIT`) is on headers + 1 line.
- Same customer debit **394295** (09/08, shipto 00000001) is on headers. Immediate neighbor **394297** (09/03) is on headers.
- Same POs already extracted: SO 393165 / 392737 and headers 393165[A/B], 392737[A/B] (including 09/11).

## Extract path (WebAppData consumes; Hermes Lead owns)

This repo has **no** Inform job, watermark table, or invoice-header filter. Path:

1. **Hermes Lead / Inform** — invoice header extract → `public.nte_invoice_h`; invoice line extract → `public.nte_invoice_d`; open AR extract → `public.nte_accounting_open_ar`. Target: Neon `steep-mode-39006779` / `neondb` / tenant `yb` (same cluster as `ep-holy-recipe-auab2r7a-pooler`; see `docs/permissions-matrix.md`).
2. Land stamps on 2026-09-19 (one `loaded_at` per table): open AR 02:00:03Z → invoice_d 02:00:15Z → invoice_h 02:00:40Z (67,256 yb rows) → so_h 02:00:54Z.
3. **WebAppData** `GET /api/settings/freshness` → `app/lib/importRecon.ts` pair `ar-invoice-headers` reads those tables read-only. No watermark / `etl_*` / `sync_log` table exists on this warehouse; last-success is inferred from `loaded_at`.

Invoice header and line extracts ran **after** open AR the same night and still omitted 394015 / 394296. Not a watermark lag.

`order_type` is blank on almost every header (only `WW` appears elsewhere). There is no warehouse doc-type column that justifies dropping these two.

## Unblock — Hermes Lead

Hermes Lead owns the Inform invoice header/line extract and the Neon `nte_*` land on `steep-mode-39006779` / `neondb`.

1. In Inform, open **394015** and **394296** for customer `0007787` / shipto `00000001`. Confirm they exist on the sales invoice header file (same number series as 394013 / 394297).
2. Re-extract those two keys into `public.nte_invoice_h` and `public.nte_invoice_d` (tenant `yb`). A 2026-09-01..09-03 window re-pull is enough if the job does **not** filter credits / header-only / zero-line docs.
3. If Inform source has **no** invoice-header row, the hole is the Inform invoice file (AR-only credit) — fix or document that source filter. Do not hide it in Import health.
4. After the next successful land, `ar-invoice-headers` should go **ok** (in-window non-OA orphan count = 0). No app merge required.

Do **not** exclude negative `balance` / `total_amount` in `importRecon.ts`. That would hide a real miss while same-day credits continue to land.
