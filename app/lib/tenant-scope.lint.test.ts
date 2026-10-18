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
  "app/api/inventory/gmroi/route.ts",
  "app/api/inventory/lacking/route.ts",
  "app/api/inventory/overview/core/route.ts",
  "app/api/inventory/overview/route.ts",
  "app/api/inventory/value/route.ts",
  "app/api/invoice/freight/route.ts",
  "app/api/invoice/margin-leak/route.ts",
  "app/api/invoice/margin/route.ts",
  "app/api/invoice/variance/breakdown/route.ts",
  "app/api/invoice/variance/route.ts",
  "app/api/kpis/route.ts",
  "app/api/monthly-revenue/route.ts",
  "app/api/ops/backorders/route.ts",
  "app/api/ops/cycle-times/route.ts",
  "app/api/ops/overview/core/route.ts",
  "app/api/ops/overview/route.ts",
  "app/api/ops/warehouse/core/route.ts",
  "app/api/ops/warehouse/route.ts",
  "app/api/ops/writers/route.ts",
  "app/api/predict/route.ts",
  "app/api/purchasing/late-inbound/route.ts",
  "app/api/purchasing/open-pos/route.ts",
  "app/api/purchasing/overview/core/route.ts",
  "app/api/purchasing/overview/route.ts",
  "app/api/purchasing/receipts/route.ts",
  "app/api/purchasing/vendors/route.ts",
  "app/api/returns/customers/route.ts",
  "app/api/returns/lines/route.ts",
  "app/api/returns/overview/core/route.ts",
  "app/api/returns/overview/route.ts",
  "app/api/returns/products/route.ts",
  "app/api/sales/route.ts",
  "app/api/top-customers/route.ts",
  "app/api/top-products/route.ts",
  "app/lib/executiveOverview.ts",
  "app/lib/executiveOverviewCore.ts",
  "app/lib/inventoryLib.ts",
  "app/lib/inventoryOverviewCore.ts",
  "app/lib/inventoryPresent.ts",
  "app/lib/inventoryQuery.ts",
  "app/lib/loadInventoryDrilldown.ts",
  "app/lib/opsLib.ts",
  "app/lib/opsOverviewCore.ts",
  "app/lib/opsOverviewSlices.ts",
  "app/lib/opsQuery.ts",
  "app/lib/opsWarehouseCore.ts",
  "app/lib/opsWarehouseSlices.ts",
  "app/lib/predictive/cash.ts",
  "app/lib/predictive/inventory.ts",
  "app/lib/predictive/purchasing.ts",
  "app/lib/predictive/run.ts",
  "app/lib/predictive/sales.ts",
  "app/lib/predictive/types.ts",
  "app/lib/purchasingLib.ts",
  "app/lib/purchasingQuery.ts",
  "app/lib/returnsLib.ts",
  "app/lib/returnsOverviewCore.ts",
  "app/lib/scope-sql.ts",
  "app/lib/tenantListColumn.ts",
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
