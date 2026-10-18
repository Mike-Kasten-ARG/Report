import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Wave 1: FAIL only for files listed here (Coder 1 appends as each report is converted).
 * Everything else is report-only so Waves 2/3 do not break CI. Unconverted files
 * are protected by the legacy fail-closed (400 Pick one tenant).
 */
export const CONVERTED_TENANT_SCOPE_FILES: string[] = [
  "app/api/ask/route.ts",
  "app/api/executive-overview/core/route.ts",
  "app/api/executive-overview/route.ts",
  "app/api/invoice/freight/route.ts",
  "app/api/invoice/margin-leak/route.ts",
  "app/api/invoice/margin/route.ts",
  "app/api/invoice/variance/breakdown/route.ts",
  "app/api/invoice/variance/route.ts",
  "app/api/kpis/route.ts",
  "app/api/monthly-revenue/route.ts",
  "app/api/sales/route.ts",
  "app/api/top-customers/route.ts",
  "app/api/top-products/route.ts",
  "app/lib/executiveOverview.ts",
  "app/lib/executiveOverviewCore.ts",
  "app/lib/scope-sql.ts",
  "app/lib/glCopy.ts",
  "app/lib/glScope.ts",
  "app/lib/glCoaAlign.ts",
  "app/lib/glLib.ts",
  "app/lib/glOverview.ts",
  "app/lib/glStatement.ts",
  "app/lib/glStatementLoad.ts",
  "app/lib/glStatement/periodAdapter.ts",
  "app/lib/glStatementPackageBudget.ts",
  "app/lib/glBudget/store.ts",
  "app/lib/glBudget/allocate.ts",
  "app/lib/financial-reporting/load.ts",
  "app/lib/glCashFlow.ts",
  "app/lib/glCashFlowMap.ts",
  "app/api/gl/alignment/route.ts",
  "app/api/gl/overview/route.ts",
  "app/api/gl/ratios/route.ts",
  "app/api/gl/raw/route.ts",
  "app/api/gl/statements/route.ts",
  "app/api/gl/statements/activity/route.ts",
  "app/api/gl/statements/layout/route.ts",
  "app/api/gl/statements/mapping/route.ts",
  "app/api/gl/statements/variance/route.ts",
  "app/api/gl/statements/package/route.ts",
  "app/api/gl/cash-flow/route.ts",
  "app/api/gl/financial-reporting/route.ts",
  "app/api/gl/budgets/route.ts",
  "app/api/gl/budgets/[id]/route.ts",
  "app/api/gl/budgets/import/route.ts",
  "app/api/gl/budgets/template/route.ts",
  "app/components/GlAlignBanner.tsx",
  "app/gl-dash/layout.tsx",
];

const ROOTS = ["app", "lib"];
const SKIP = new Set(["node_modules", ".next"]);
const TENANT_NULL_ESCAPE =
  /\(\s*\$\{[^}]+\}::text\s+IS NULL OR[\s\S]{0,160}(?:tenant_id|company_tag|companyTag)/gi;

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    if (SKIP.has(entries[i])) continue;
    const full = join(dir, entries[i]);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (st.isFile() && /\.(ts|tsx|js|mjs)$/.test(entries[i]) && !entries[i].endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function offendersIn(rel: string, src: string): number {
  const copy = src.match(TENANT_NULL_ESCAPE);
  return copy ? copy.length : 0;
}

test("tenant NULL-escape lint: fail converted allowlist only; report-only otherwise", function () {
  const root = process.cwd();
  const files: string[] = [];
  for (let i = 0; i < ROOTS.length; i++) walk(join(root, ROOTS[i]), files);
  const converted = new Set(
    CONVERTED_TENANT_SCOPE_FILES.map(function (p) {
      return p.split("\\").join("/");
    })
  );
  const report: { file: string; count: number }[] = [];
  const convertedHits: { file: string; count: number }[] = [];
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = relative(root, files[i]).split("\\").join("/");
    const src = readFileSync(files[i], "utf8");
    const n = offendersIn(rel, src);
    if (!n) continue;
    total += n;
    report.push({ file: rel, count: n });
    if (converted.has(rel)) convertedHits.push({ file: rel, count: n });
  }
  console.log(
    "[tenant-scope.lint] NULL-escape tenant/company matches: " +
      total +
      " across " +
      report.length +
      " files (report-only unless in CONVERTED_TENANT_SCOPE_FILES)"
  );
  for (let i = 0; i < report.length; i++) {
    console.log("  " + report[i].file + " (" + report[i].count + ")");
  }
  assert.deepEqual(
    convertedHits,
    [],
    "Converted files still have NULL-escape tenant filters: " +
      convertedHits
        .map(function (row) {
          return row.file;
        })
        .join(", ")
  );
});
