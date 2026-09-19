# Import health Watch leftovers: 394015 / 394296

**Verdict: UNBLOCK.** Inform `invoice_h` extract hole. Re-extract those keys into `nte_invoice_h`. Do not clear Watch in Ask Mike code.

Confirmed keys (not typos): **394015** and **394296**.  
Cust **0007787**, shipto **00000001**, tenant **yb**.  
Neon: project `steep-mode-39006779` / db `neondb`.  
Join: `TRIM(nte_accounting_open_ar.invoice_num) = TRIM(nte_invoice_h.invoice_num)` plus `TRIM(tenant_id) = 'yb'`.

#271 already dropped `OA*` and windowed left dates to the first dense `nte_invoice_h` month (2024-01). In-window non-OA leftovers are **exactly these two**.

No `NTE_*` ALTER. Ask Mike / WebAppData only. This memo is the chase record.

## Why Watch stays

Both keys are on `public.nte_accounting_open_ar` and **absent** from `public.nte_invoice_h` (and `nte_invoice_d`). Exact-trim join. That is a landed Inform→NTE miss, not an Ask Mike join bug.

Clearing Watch would need a justified document-type exclusion. Credits are **not** that rule: other Sep 2026 negatives land on `invoice_h` (394002–394013 except unused 394007). Same-cust **394295** (+1,949.23, 09/08) and neighbor **394297** landed.

## The two keys (open AR, yb)

| invoice_num | cust_num | shipto | invoice_date | total / balance | cust_po | on `nte_invoice_h` | on `nte_invoice_d` |
|---|---|---|---|---|---|---|---|
| **394015** | 0007787 | 00000001 | 09/01/2026 | −47.07 / −47.07 | 217 Brewers Bd | no | no |
| **394296** | 0007787 | 00000001 | 09/03/2026 | −7,188.23 / −7,188.23 | \*PO-02586\* | no | no |

Sequence holes: 394015 missing between 394013 and 394017; 394296 missing between 394295 and 394297.

## Inform → NTE path in this repo (consumer only)

WebAppData has **no** Inform job, watermark table, or invoice-header filter that can be re-triggered from this repo.

| In-repo piece | Role |
|---|---|
| `app/lib/importRecon.ts` pair `ar-invoice-headers` | Read-only Watch: open AR keys vs `nte_invoice_h` |
| `app/lib/importHealth.ts` / `importHealthJobs.ts` / `dataFreshness.ts` | Freshness from `loaded_at` (or optional `watermark` / `sync_log` / `etl_run` if present) |
| `GET /api/settings/freshness` | Surfaces the Watch |
| Vercel crons (`vercel.json`) | Brief / mail / Ask only — **not** NTE land |

No `etl_*` / `sync_log` / watermark table exists on `steep-mode-39006779` / `neondb`. Last land stamps (2026-09-19, one `loaded_at` per table): open AR 02:00:03Z → invoice_d 02:00:15Z → invoice_h 02:00:40Z (67,256 yb rows). Invoice extract ran **after** open AR and still omitted these two keys.

Unblock owner = whoever runs the **Inform → NTE `nte_invoice_h`** extract for tenant `yb` (and the matching `nte_invoice_d` pull). That job is **not** in WebAppData.

## Unblock

1. Re-extract Inform invoice headers (and details) for **394015** and **394296** into `public.nte_invoice_h` / `public.nte_invoice_d`, tenant `yb`. A 2026-09-01..09-03 window is enough if credits are included.
2. If Inform source has no header row, the hole is the Inform invoice file — fix or document that source filter. Do not hide it in Import health.
3. After the next successful land, `ar-invoice-headers` should go **ok**. No Ask Mike code change.

Do **not** exclude negative `balance` / `total_amount` in `importRecon.ts`.
