# Combined-coverage e2e (batch B14)

Playwright smoke + API `combined = sum of singles` harness for UC8 multi-tenant QA.
This directory is **test infrastructure only**. It is not part of `npm test` / Vercel CI
unless the live env vars below are set.

Nothing here merges without CPO review. Do not commit credentials.

## How to run

Against a Vercel preview or local app:

```bash
export E2E_BASE_URL=https://<preview>.vercel.app   # or http://localhost:3000
export E2E_ENV=prev                                 # prev | prod
export E2E_BATCH=B14
export E2E_USER_MT_CPG_BF_USERNAME=mt_cpg_bf
export E2E_USER_MT_CPG_BF_PASSWORD='...'            # from the secure store only

npx playwright install chromium                     # once per machine
npm run test:e2e                                    # Playwright smoke
npm run test:combined-sum                           # live API sum (or: npx tsx e2e/api/run.ts)
```

If `E2E_BASE_URL` or credentials are missing, both commands **skip with exit 0**.
`npm test` stays green: it only runs the pure sum-math tests in
`scripts/combined-sum-contract.test.ts` and skips the live calls.

Restricted / single-only views need their own user env (see below). Views whose
user is unset are skipped, not failed.

## Env var names

| Variable | Purpose |
|---|---|
| `E2E_BASE_URL` | Preview or local origin (no trailing slash) |
| `E2E_ENV` | `prev` or `prod` (screenshot names) |
| `E2E_BATCH` | Batch id, default `B14` |
| `E2E_SCREENSHOT_DIR` | Default `e2e/artifacts/cc` (QA machines can set `/workspace/askmike-review/cc`) |
| `E2E_VIEWPORTS` | Default `1440,400` |
| `E2E_VIEWS` | Default `combined,single-cpg,rep` |
| `E2E_TENANTS` | Tags for the sum harness, default `cpg,bf` |
| `E2E_SKIP` | `1` forces a clean skip |
| `E2E_USER_MT_CPG_BF_USERNAME` / `E2E_USER_MT_CPG_BF_PASSWORD` | Combined + switched singles (`mt_cpg_bf`) |
| `E2E_USERNAME` / `E2E_PASSWORD` | Fallback for `mt_cpg_bf` only |
| `E2E_USER_ST_CPG_USERNAME` / `E2E_USER_ST_CPG_PASSWORD` | Single-tenant-only (`st_cpg`) |
| `E2E_USER_SALES_CODE_USERNAME` / `E2E_USER_SALES_CODE_PASSWORD` | Restricted combined (`sales_code`) |
| `E2E_USER_SALES_NONE_USERNAME` / `E2E_USER_SALES_NONE_PASSWORD` | Restricted, no codes (`sales_none`) |
| `E2E_USER_TEMP_MASTER_USERNAME` / `E2E_USER_TEMP_MASTER_PASSWORD` | Master |

Credentials are read only from env. They are never written to the repo, HAR, console
logs, or screenshot names. Do not print them in CI logs.

## Screenshots

`cc-<batch>-<env>-<user>-<view>-<screen-slug>-<viewport>.png`

Example: `cc-B14-prev-mt_cpg_bf-combined-invoice-dash-overview-1440.png`

Matching `.har` (API URLs + statuses only, no cookies) and `.console.txt` use the
same basename. The live sum report is `cc-<batch>-sums.md`.

## Extending in later batches

1. **Screens:** add `e2e/combined/screens/bXX.ts` and concat it in
   `e2e/combined/screens/index.ts` (or call `addScreens([...])`).
2. **API sum:** push onto `SUM_ENDPOINTS` in `e2e/api/endpoints.ts` via
   `addSumEndpoints`. Use `op: "sum"` for counts/currency, `op: "ratio"` with
   `num`/`den` (recomputed from summed parts), `op: "abs-sum"` for N1 (abs after
   summing signed values).

The smoke spec is data-driven from the catalog. Per screen × view it asserts:

- no raw `API Error` / “This card could not load” box
- `expect: "notice"` screens show `PickOneTenantNotice` (400 on `/api/*` allowed)
- `expect: "combined"` screens: all `/api/*` &lt; 400 and no console errors
