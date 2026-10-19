# Combined-coverage e2e (batch B14)

Playwright smoke + API `combined = sum of singles` harness for UC8 multi-tenant QA.
This directory is **test infrastructure only**. `npm test` never hits a live site:
the live Playwright/API paths require `E2E_LIVE=1` (and never prod unless
`E2E_ENV=prod` plus `E2E_ALLOW_PROD_READ=1`). `npm test` does not delete `e2e/.auth`.

Nothing here merges without CPO review. Do not commit credentials. Never log
passwords, tokens, or `VERCEL_AUTOMATION_BYPASS_SECRET`.

## How to run

Against a Vercel preview or local app:

```bash
export E2E_LIVE=1
export E2E_BASE_URL=https://<preview>.vercel.app   # or http://localhost:3000
export E2E_ENV=prev                                 # required: prev | prod
export E2E_BATCH=B14
export E2E_USER_MT_CPG_BF_USERNAME=mt_cpg_bf
export E2E_USER_MT_CPG_BF_PASSWORD='...'            # from the secure store only
# optional, never printed:
# export VERCEL_AUTOMATION_BYPASS_SECRET='...'
# pending later-batch Pick-one screens fail the run unless:
# export E2E_ALLOW_PENDING=1

npx playwright install chromium                     # once per machine
npm run test:e2e                                    # Playwright smoke
npm run test:combined-sum                           # live API sum (tsx@4.19.2 via run-tests.mjs pin)
npm run typecheck:e2e                               # tsc -p e2e/tsconfig.json
```

If `E2E_LIVE` is not `1`, or `E2E_BASE_URL` / credentials are missing, both
commands **skip with exit 0**. Disagreeing `E2E_BASE_URL` host and `E2E_ENV`
**refuses to start** (exit 1): `askmike.tools` requires `E2E_ENV=prod`; any
other host must not be prod. Prod live reads also need `E2E_ALLOW_PROD_READ=1`.

`npm test` stays green: it only runs the pure helper/sum tests in `scripts/`
and skips the live calls.

Restricted / single-only views need their own user env (see below). Views whose
user is unset are skipped, not failed. `st-cpg` is a real single-tenant user
view (`st_cpg`), not `mt_cpg_bf` with `?tenant=cpg`.

## Env var names

| Variable | Purpose |
|---|---|
| `E2E_LIVE` | `1` required to hit a live site (Playwright or API sum) |
| `E2E_BASE_URL` | Preview or local origin (no trailing slash) |
| `E2E_ENV` | **Required** `prev` or `prod` (must match the base URL host) |
| `E2E_ALLOW_PROD_READ` | `1` required in addition to `E2E_ENV=prod` for prod reads |
| `E2E_ALLOW_PENDING` | `1` allows exit 0 when EXPECTED-NOTICE (later-batch) screens remain |
| `E2E_BATCH` | Batch id, default `B14` |
| `E2E_SCREENSHOT_DIR` | Default `e2e/artifacts/cc`. Must be under `e2e/artifacts` (gitignored) or `/workspace/askmike-review` |
| `E2E_VIEWPORTS` | Comma widths; default `1440,400` (desktop ≥500, mobile &lt;500) |
| `E2E_VIEWS` | Default `combined,single-cpg,rep` (add `st-cpg` for the single-tenant user) |
| `E2E_TENANTS` | Tags for the sum harness, default `cpg,bf` |
| `E2E_SKIP` | `1` forces a clean skip |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Same-origin bypass header only (never a global header, never stored in `.auth`) |
| `E2E_USER_MT_CPG_BF_USERNAME` / `E2E_USER_MT_CPG_BF_PASSWORD` | Combined + switched singles (`mt_cpg_bf`) |
| `E2E_USERNAME` / `E2E_PASSWORD` | Fallback for `mt_cpg_bf` only |
| `E2E_USER_ST_CPG_USERNAME` / `E2E_USER_ST_CPG_PASSWORD` | Single-tenant-only (`st_cpg`) |
| `E2E_USER_SALES_CODE_USERNAME` / `E2E_USER_SALES_CODE_PASSWORD` | Restricted combined (`sales_code`) |
| `E2E_USER_SALES_NONE_USERNAME` / `E2E_USER_SALES_NONE_PASSWORD` | Restricted, no codes (`sales_none`) |
| `E2E_USER_TEMP_MASTER_USERNAME` / `E2E_USER_TEMP_MASTER_PASSWORD` | Master |

Credentials are read only from env. They are never written to the repo, HAR, console
logs, or screenshot names. Do not print them in CI logs. Playwright deletes
`e2e/.auth` after an e2e run; `npm test` does not.

Setup logs in through the same-origin Auth.js API (`GET /api/auth/csrf`,
`POST /api/auth/callback/credentials`, `GET /api/auth/session`), injects the
session cookies, then installs the write guard — it never POSTs `/login`.
Every browser context is created with `serviceWorkers: "block"`. Contexts
route-block non-GET/HEAD requests to the **app origin** except `/api/auth/*`
(including Next server-action POSTs to page URLs) and record a blocked write
as a failure. The Vercel bypass header is attached only on the app origin and
stripped on other-origin redirect hops. `_vercel_jwt` is never stored in
`e2e/.auth` (and the directory is deleted after the run). Combined-scope views
send `tenant=all` explicitly.

## Screenshots

`cc-<batch>-<env>-<user>-<view>-<screen-slug>-<viewport>.png`

Example: `cc-B14-prev-mt_cpg_bf-combined-invoice-dash-overview-1440.png`

Matching `.har` (API URLs + real HTTP methods + statuses only, no cookies) and `.console.txt` use the
same basename. The live sum report is `cc-<batch>-sums.md`. The smoke run also
writes `cc-<batch>-<viewport>-summary.json` and `cc-<batch>-<viewport>-summary.md`.

## Extending in later batches

1. **Screens:** add `e2e/combined/screens/bXX.ts` and concat it in
   `e2e/combined/screens/index.ts` (or call `addScreens([...])`). Move the
   route out of `CATALOG_EXCLUDES` when it graduates into the catalog.
2. **API sum:** push onto `SUM_ENDPOINTS` in `e2e/api/endpoints.ts` via
   `addSumEndpoints`. Use `op: "sum"` for counts/currency, `op: "ratio"` with
   `num`/`den` (recomputed from summed parts), `op: "abs-sum"` for N1 (abs after
   summing signed values), `op: "abs-per-tenant"` when each tenant already abs'd
   the value (skip the sum unless signed parts are exposed).

The smoke spec is data-driven from `classifyScreen(screen, view)`:

- `combine` — page loads; **Pick one tenant is a hard FAIL**; `/api/*` &lt; 400; no console errors; `/login`, `/no-access`, `/forbidden` fail
- `notice-expected` — recorded as **EXPECTED-NOTICE** (summary count, **never a pass**). The run **exits non-zero** if any exist unless `E2E_ALLOW_PENDING=1`
- `na` — static/auth/master; skip tenant assertions; counted separately
- `blocked` — e.g. GL for a sales rep: assert lock (redirect off `/gl-dash`, `/no-access`/`/forbidden`, lock copy, or `/api/gl` 403)
