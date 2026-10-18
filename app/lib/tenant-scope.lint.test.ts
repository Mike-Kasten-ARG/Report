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
  "app/api/ap/open/route.ts",
  "app/api/ap/paid/route.ts",
  "app/api/ar/open/route.ts",
  "app/api/ar/paid/route.ts",
  "app/api/ask/route.ts",
  "app/api/collections/aging/[bucket]/route.ts",
  "app/api/collections/aging/buckets/[id]/customers/route.ts",
  "app/api/collections/aging/buckets/route.ts",
  "app/api/collections/aging/customers/route.ts",
  "app/api/collections/aging/invoices/route.ts",
  "app/api/collections/aging/route.ts",
  "app/api/collections/context/customers/route.ts",
  "app/api/collections/letters/invoices/route.ts",
  "app/api/collections/notes/route.ts",
  "app/api/collections/over-promise/route.ts",
  "app/api/collections/promises/route.ts",
  "app/api/collections/tasks/route.ts",
  "app/api/drilldown/export/route.ts",
  "app/api/drilldown/route.ts",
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
  "app/lib/collections/aging.ts",
  "app/lib/collections/agingApi.ts",
  "app/lib/collections/askTools.ts",
  "app/lib/collections/contextCustomers.ts",
  "app/lib/collections/eligibleInvoices.ts",
  "app/lib/collections/invoiceShape.ts",
  "app/lib/collections/invoices.ts",
  "app/lib/collections/letterAuth.ts",
  "app/lib/collections/loadAging.ts",
  "app/lib/collections/loadCollectors.ts",
  "app/lib/collections/loadEligibleInvoices.ts",
  "app/lib/collections/loadLetterInvoices.ts",
  "app/lib/collections/loadManagerStrip.ts",
  "app/lib/collections/loadOverPromise.ts",
  "app/lib/collections/loadTasks.ts",
  "app/lib/collections/overPromise.ts",
  "app/lib/collections/store.ts",
  "app/lib/collections/tasks.ts",
  "app/lib/executiveOverview.ts",
  "app/lib/executiveOverviewCore.ts",
  "app/lib/loadApDrilldown.ts",
  "app/lib/loadArDrilldown.ts",
  "app/lib/loadDrilldown.ts",
  "app/lib/loadInvoiceDrilldown.ts",
  "app/lib/loadOpenOrderDrilldown.ts",
  "app/lib/openArOverdue.ts",
  "app/lib/scope-sql.ts",
  "app/lib/tenantScopeQuery.ts",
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
