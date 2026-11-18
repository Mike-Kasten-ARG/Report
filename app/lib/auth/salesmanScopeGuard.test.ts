import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { getActiveSalesmanScope, UNRESTRICTED_SALESMAN_SCOPE } from "./salesmanFilter";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";

const ROOT = process.cwd();

function walk(dir: string, out: string[]) {
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    const full = join(dir, entries[i]);
    const rel = relative(ROOT, full).replace(/\\/g, "/");
    if (/(?:^|\/)(?:node_modules|\.git|\.next)$/.test(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (/\.tsx?$/.test(entries[i])) out.push(rel);
  }
}

/** Contract: Collections / CRM / GL / Purchasing / Inventory are not salesman-scoped. */
const INTENTIONAL_UNSCOPED =
  /(?:^|\/)app\/api\/(?:collections|crm|gl|purchasing|inventory|schema|admin|master-settings|settings|briefing|auth|cron)\//;

const SKIP =
  /(?:^|\/)(?:.*\.test\.ts)$/;

const SCOPED_PATH =
  /parseYearMonth|parseInvoiceYearMonth|parseQuoteQuery|scopedResolvedInvoiceSalesman|scoped360SalesmanFromParams|scoped360Salesman|scopedSalesmanFilterValue|applySalesmanScope|filterSalesmanOptions|parseArQuery|parseOpenOrderQuery|parseReturnsQuery|parseOpsQuery|runAskQuestion|askContextFromRequest/;

function readsSalesmanFilter(src: string) {
  if (src.indexOf("${salesman}") >= 0) return true;
  if (/searchParams\.get(?:All)?\(\s*["']salesman["']/.test(src)) return true;
  if (/body\s*&&\s*body\.salesman/.test(src)) return true;
  if (/filters\.salesman/.test(src) && /askContextFromRequest|scopedSalesmanFilterValue/.test(src)) return true;
  return false;
}

test("getActiveSalesmanScope stays unrestricted outside a session (background jobs)", function () {
  resetRequestSalesmanScopeForTests();
  const filter = readFileSync(join(ROOT, "app/lib/auth/salesmanFilter.ts"), "utf8");
  assert.match(filter, /Background jobs \(cron \/ briefing\) rely on that default/);
  assert.equal(getActiveSalesmanScope().mode, UNRESTRICTED_SALESMAN_SCOPE.mode);
  assert.equal(getActiveSalesmanScope().userType, "tenant_admin");
});

test("sessionTenant returns and binds salesmanScope without enterWith", function () {
  const src = readFileSync(join(ROOT, "app/lib/auth/sessionTenant.ts"), "utf8");
  assert.match(src, /salesmanScope: SalesmanScope/);
  assert.match(src, /bindAndScope|bindRequestSalesmanScope/);
  assert.match(src, /salesmanScope: tenant\.salesmanScope/);
  assert.equal(src.indexOf("enterSalesmanScope"), -1);
  assert.equal(src.indexOf(".enterWith("), -1);
  const als = readFileSync(join(ROOT, "app/lib/auth/salesmanScopeAls.ts"), "utf8");
  assert.match(als, /runWithSalesmanScope/);
  assert.match(als, /peekRequestSalesmanScope/);
  assert.equal(als.indexOf(".enterWith("), -1);
});

test("every BI API route that reads a salesman filter goes through the scoped path", function () {
  const files: string[] = [];
  walk(join(ROOT, "app/api"), files);
  const missing: string[] = [];
  let scanned = 0;
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    if (SKIP.test(rel) || INTENTIONAL_UNSCOPED.test(rel)) continue;
    const src = readFileSync(join(ROOT, rel), "utf8");
    if (!readsSalesmanFilter(src)) continue;
    scanned += 1;
    if (!SCOPED_PATH.test(src)) missing.push(rel);
    else if (
      !/scoped\.salesmanScope|peekRequestSalesmanScope|tenant\.salesmanScope|querySalesmanScope\(scope\)/.test(src) &&
      !INTENTIONAL_UNSCOPED.test(rel)
    ) {
      missing.push(rel + " (missing explicit or session-derived salesmanScope)");
    }
  }
  assert.ok(scanned >= 20, "expected to scan salesman-filter API routes, got " + scanned);
  assert.deepEqual(missing, []);
});

test("query wrappers that feed AR / orders / returns / ops pass parseYearMonth salesman through", function () {
  const wrappers = [
    "app/lib/arQuery.ts",
    "app/lib/openOrderQuery.ts",
    "app/lib/returnsQuery.ts",
    "app/lib/opsQuery.ts",
  ];
  for (let i = 0; i < wrappers.length; i++) {
    const src = readFileSync(join(ROOT, wrappers[i]), "utf8");
    assert.match(src, /parseYearMonth/, wrappers[i]);
    assert.match(src, /salesman:\s*base\.salesman/, wrappers[i]);
    assert.match(src, /parseYearMonth\(request, undefined, scope\)/, wrappers[i]);
  }
});

test("lib files that parse salesman off the request use the scoped helpers", function () {
  const files: string[] = [];
  walk(join(ROOT, "app/lib"), files);
  const missing: string[] = [];
  let scanned = 0;
  const skipLib = /(?:^|\/)(?:.*\.test\.ts|crm\/|collections\/|use[A-Z][^/]*\.ts)/;
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    if (skipLib.test(rel)) continue;
    const src = readFileSync(join(ROOT, rel), "utf8");
    const readsParam =
      /searchParams\.get(?:All)?\(\s*["']salesman["']/.test(src) || /body\s*&&\s*body\.salesman/.test(src);
    if (!readsParam) continue;
    scanned += 1;
    if (!SCOPED_PATH.test(src)) missing.push(rel);
  }
  assert.ok(scanned >= 2, "expected lib request parsers, got " + scanned);
  assert.deepEqual(missing, []);
});

test("BUG salesman leak: invoice variance breakdown by=salesman uses raw id/entity", function () {
  const src = readFileSync(join(ROOT, "app/api/invoice/variance/breakdown/route.ts"), "utf8");
  assert.match(src, /parseYearMonth|parseInvoiceYearMonth/);
  const usesRawEntityId = /const salesman = by === ["']salesman["'] \? entityId : parsed\.salesman/.test(src);
  assert.equal(
    usesRawEntityId,
    false,
    "by=salesman id/entity must go through applySalesmanScope; raw entityId lets a salesman fetch another rep's mix"
  );
});

test("loadSalesman360 keeps __none__ empty and does not coerce it to the assigned-rep chooser", function () {
  const src = readFileSync(join(ROOT, "app/lib/mikes360/salesman360.ts"), "utf8");
  assert.match(src, /resolveSalesman360Selection/);
  assert.match(src, /selection\.kind === ["']none["']/);
  assert.equal(
    /if\s*\(\s*selected\s*===\s*SALESMAN_NONE_SENTINEL\s*\)\s*selected\s*=\s*["']["']/.test(src),
    false,
    "do not coerce __none__ to \"\"; that falls back to the assigned-rep chooser"
  );
  const assemble = readFileSync(join(ROOT, "app/lib/mikes360/assemble.ts"), "utf8");
  assert.match(assemble, /kind:\s*["']none["']/);
  assert.match(assemble, /getAll\(["']salesman["']\)/);
});

test("Ask Mike POST and 360 GET read salesman through the scoped helpers", function () {
  const ask = readFileSync(join(ROOT, "app/api/ask/route.ts"), "utf8");
  assert.match(ask, /canAccessTab/);
  assert.match(ask, /body && body\.salesman/);
  const run = readFileSync(join(ROOT, "app/lib/ask/run.ts"), "utf8");
  assert.match(run, /scopedSalesmanFilterValue\(input\.salesman,\s*salesmanScope\)/);
  assert.match(run, /scopedSalesmanFilterValue\(why\.entityId,\s*salesmanScope\)/);
  assert.match(ask, /salesmanScope: gated\.tenant \? gated\.tenant\.salesmanScope/);

  const tools = readFileSync(join(ROOT, "app/lib/askTools.ts"), "utf8");
  assert.match(
    tools,
    /scopedSalesmanFilterValue\(\s*overrideFilter\(ctx\.salesman, args\.salesman\),\s*ctx\.tenantScope \? querySalesmanScope\(ctx\.tenantScope\) : ctx\.salesmanScope\s*\)/
  );

  const threeSixty = [
    "app/api/mikes-360/salesman/route.ts",
    "app/api/mikes-360/customer/route.ts",
    "app/api/mikes-360/vendor/route.ts",
    "app/api/mikes-360/product/route.ts",
    "app/api/mikes-360/product-line/route.ts",
    "app/api/mikes-360/customers/[id]/variance/route.ts",
  ];
  for (let i = 0; i < threeSixty.length; i++) {
    const src = readFileSync(join(ROOT, threeSixty[i]), "utf8");
    assert.match(src, /scoped360SalesmanFromParams\(searchParams,\s*scoped\.salesmanScope\)/, threeSixty[i]);
    assert.match(src, /requireApiTenantTab/, threeSixty[i]);
  }
  const variance = readFileSync(join(ROOT, "app/api/mikes-360/customers/[id]/variance/route.ts"), "utf8");
  assert.match(variance, /salesmanScope:\s*scoped\.salesmanScope/);
  assert.match(variance, /failClosed:\s*true/);
  const customersList = readFileSync(join(ROOT, "app/api/mikes-360/customers/route.ts"), "utf8");
  assert.match(customersList, /scoped\.salesmanScope/);

  const filters = readFileSync(join(ROOT, "app/api/filters/route.ts"), "utf8");
  assert.match(filters, /buildSalesmanFilterOptions/);
  assert.match(filters, /querySalesmanScope\(scope\)/);
  assert.match(filters, /requireApiTenantScope/);
  assert.doesNotMatch(filters, /filterSalesmanOptions/);

  const exportRoute = readFileSync(join(ROOT, "app/api/drilldown/export/route.ts"), "utf8");
  assert.match(exportRoute, /querySalesmanScope\(scoped\.scope\)/);
  const drillRoute = readFileSync(join(ROOT, "app/api/drilldown/route.ts"), "utf8");
  assert.match(drillRoute, /querySalesmanScope\(scoped\.scope\)/);
  assert.match(drillRoute, /requireApiTenant/);
});
