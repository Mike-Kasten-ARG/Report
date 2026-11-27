import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  gatedProductIdForPath,
  isLoginMasterOnlyPath,
  isServicePath,
  productFromPath,
  productsForSession,
  sessionCanAccessProductPath,
} from "../products";
import { PRODUCT_ACCESS_IDS } from "../auth/productAccess";
import { SERVICE_PRODUCT_NAME } from "../brand";
import { SERVICE_OPEN_TO_TENANTS, canAccessServiceProduct } from "./productAccess";
import { SERVICE_HREF, SERVICE_NAV, isServicePathname, serviceDispatchHref, serviceJobHref, serviceNavActive } from "./routes";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("product name is exactly AskMike Service", function () {
  assert.equal(SERVICE_PRODUCT_NAME, "AskMike Service");
  assert.equal(productFromPath("/service").label, "AskMike Service");
});

test("hidden launch: only Masters see or reach AskMike Service", function () {
  assert.equal(SERVICE_OPEN_TO_TENANTS, false);
  function ids(u: Parameters<typeof productsForSession>[0]) {
    return productsForSession(u).map(function (p) {
      return p.id;
    });
  }
  assert.ok(ids({ isMaster: true }).indexOf("service") >= 0);
  assert.equal(ids({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }).indexOf("service"), -1);
  assert.equal(ids({ isMaster: false, forceDemo: true }).indexOf("service"), -1);
  assert.equal(ids({ isMaster: false, allowedProducts: ["bi", "service"] }).indexOf("service"), -1);
  assert.equal(canAccessServiceProduct({ isMaster: true }), true);
  assert.equal(canAccessServiceProduct({ is_master: true }), true);
  assert.equal(canAccessServiceProduct({ isMaster: false, serviceEnabled: true }), false);
  assert.equal(canAccessServiceProduct({ forceDemo: true }), false);
  assert.equal(canAccessServiceProduct(null), false);
});

test("middleware: /service and /api/service are Master-only paths (non-Masters refused)", function () {
  for (const p of ["/service", "/service/jobs", "/service/jobs/abc", "/api/service", "/api/service/dashboard"]) {
    assert.equal(isLoginMasterOnlyPath(p), true, p);
    assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }, p), false, p);
    assert.equal(sessionCanAccessProductPath({ isMaster: false, forceDemo: true }, p), false, p);
    assert.equal(sessionCanAccessProductPath({ isMaster: true }, p), true, p);
    assert.equal(gatedProductIdForPath(p), null, p);
  }
  for (const p of ["/services", "/serviceability", "/terms-of-service", "/api/services"]) {
    assert.equal(isServicePath(p), false, p);
    assert.equal(isLoginMasterOnlyPath(p), false, p);
  }
  const mw = read("middleware.ts");
  assert.match(mw, /isLoginMasterOnlyPath\(path\)/);
});

test("service is not a tenant_product_access entitlement (no ALTER, separate table)", function () {
  assert.deepEqual(PRODUCT_ACCESS_IDS.slice(), ["bi", "crm", "collections"]);
  assert.doesNotMatch(read("app/lib/auth/productAccessStore.ts"), /service/);
  assert.doesNotMatch(read("app/lib/auth/productAccess.sql"), /service/);
});

test("AppShell mounts ServiceShell for /service only; layout gates and shows Setup needed", function () {
  const shell = read("app/components/AppShell.tsx");
  assert.match(shell, /isServicePath\(path\)\) return "service"/);
  assert.match(shell, /<ServiceShell \/>/);
  const layout = read("app/service/layout.tsx");
  assert.match(layout, /await requireServicePage\(await requireLiveSessionOrRedirect\(\)\)/);
  assert.match(layout, /probeServiceSchema\(\)/);
  assert.match(layout, /<ServiceSetupNeeded/);
  const page = read("app/lib/service/requireServicePage.ts");
  assert.match(page, /requireLiveSessionOrRedirect/);
  assert.match(page, /canAccessServiceProduct/);
});

test("API auth: Master gate, single tenant (combined → Pick one tenant), tech lookup", function () {
  const auth = read("app/lib/service/auth.ts");
  assert.match(auth, /requireMasterSession\(\)/);
  assert.match(auth, /requireApiTenantScope\(request\)/);
  assert.match(auth, /requireExplicitTenantForWrite\(scoped\.tenant, request\)/);
  assert.match(auth, /requireSingleTenantScope\(scoped\.scope\)/);
  assert.doesNotMatch(auth, /masterNoTenant/);
  const handler = read("app/lib/service/routeHandler.ts");
  assert.match(handler, /requireServiceTenant\(request\)/);
  assert.match(handler, /serviceHttpResponse\(e, logLabel\)/);
  for (const f of [
    "app/api/service/settings/route.ts",
    "app/api/service/technicians/route.ts",
    "app/api/service/technicians/[id]/route.ts",
    "app/api/service/dashboard/route.ts",
    "app/api/service/reports/route.ts",
  ]) {
    assert.match(read(f), /serviceApi\(/, f);
  }
});

test("A pages are dashboard/reports/settings, not placeholders", function () {
  assert.doesNotMatch(read("app/service/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/dashboard/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/reports/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/settings/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/customers/page.tsx"), /ServicePlaceholder/);
});

test("routes + nav", function () {
  assert.equal(SERVICE_HREF, "/service");
  assert.deepEqual(
    SERVICE_NAV.map(function (n) {
      return n.name;
    }),
    ["Dashboard", "Dispatch", "Customers", "Jobs", "Estimates", "Invoices", "Pricebook", "Reports", "Import", "Settings"]
  );
  assert.equal(serviceNavActive("/service", "/service"), true);
  assert.equal(serviceNavActive("/service/dashboard", "/service"), true);
  assert.equal(serviceNavActive("/service/jobs", "/service"), false);
  assert.equal(serviceNavActive("/service/jobs/123", "/service/jobs"), true);
  assert.equal(serviceJobHref("a b", "estimates"), "/service/jobs/a%20b?tab=estimates");
  assert.equal(serviceJobHref("x"), "/service/jobs/x");
  assert.equal(serviceDispatchHref("2026-11-27"), "/service/dispatch?date=2026-11-27");
  assert.equal(isServicePathname("/api/service/jobs"), true);
  assert.equal(isServicePathname("/services"), false);
});

test("service code never touches CRM/Hermes, nte_ or env directly", function () {
  const files = [
    "app/lib/service/db.ts",
    "app/lib/service/auth.ts",
    "app/lib/service/productAccess.ts",
    "app/lib/service/pricing.ts",
    "app/lib/service/routes.ts",
    "app/lib/service/types.ts",
    "app/lib/service/settingsStore.ts",
    "app/lib/service/dashboardStore.ts",
    "app/lib/service/reportsStore.ts",
    "app/lib/service/routeHandler.ts",
    "app/components/service/ServiceShell.tsx",
    "app/service/layout.tsx",
    "app/api/service/settings/route.ts",
    "app/api/service/dashboard/route.ts",
    "app/api/service/reports/route.ts",
    "app/api/service/technicians/route.ts",
    "app/api/service/technicians/[id]/route.ts",
    "app/lib/service/calendar.ts",
  ];
  for (const f of files) {
    // Code only: doc comments legitimately say "never CRM_DATABASE_URL / Hermes / nte_".
    const src = read(f)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(src, /CRM_DATABASE_URL|getCrmSql|hermes/i, f);
    assert.doesNotMatch(src, /\bnte_/i, f);
    assert.doesNotMatch(src, /process\.env/, f);
    assert.doesNotMatch(src, /CREATE TABLE|ALTER TABLE/, f);
  }
});
