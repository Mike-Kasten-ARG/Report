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
import { SERVICE_DASHBOARD_HREF, SERVICE_HREF, SERVICE_NAV, isServicePathname, serviceDispatchHref, serviceJobHref, serviceNavActive } from "./routes";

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
  assert.equal(canAccessServiceProduct({ isMaster: true, forceDemo: true }), true);
  assert.equal(canAccessServiceProduct({ isMaster: false, serviceEnabled: true }), false);
  assert.equal(canAccessServiceProduct({ forceDemo: true }), false);
  assert.equal(canAccessServiceProduct(null), false);
  assert.match(read("app/lib/service/productAccess.ts"), /Master with force_demo still sees it/);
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

test("New job is only on the fully set-up shell, not Pick-one-company or Setup needed", function () {
  const layout = read("app/service/layout.tsx");
  const pickIdx = layout.indexOf("service-pick-tenant");
  const setupIdx = layout.indexOf("ServiceSetupNeeded");
  const barIdx = layout.lastIndexOf("<ServiceTopBar");
  assert.ok(pickIdx >= 0 && setupIdx >= 0 && barIdx > pickIdx && barIdx > setupIdx);
  assert.doesNotMatch(read("app/components/service/ServiceShell.tsx"), /ServiceNewJobButton|service-new-job/);
  assert.match(read("app/components/service/ServiceTopBar.tsx"), /data-testid="service-new-job"/);
  assert.match(read("app/components/service/ServiceTopBar.tsx"), /no-print/);
  assert.match(read("app/components/service/ServiceTopBar.tsx"), /bg-m-btn-primary/);
  assert.match(read("app/components/service/ServiceTopBar.tsx"), /text-m-btn-primary-fg/);
  assert.match(read("app/globals.css"), /@media print \{[\s\S]*\.no-print \{/);
  assert.doesNotMatch(read("app/components/service/ServiceSetupNeeded.tsx"), /service-new-job|ServiceNewJobButton/);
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
  assert.match(read("app/service/page.tsx"), /redirect\(SERVICE_DASHBOARD_HREF\)/);
  assert.doesNotMatch(read("app/service/dashboard/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/reports/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/settings/page.tsx"), /ServicePlaceholder/);
  assert.doesNotMatch(read("app/service/customers/page.tsx"), /ServicePlaceholder/);
  assert.match(read("app/service/customers/page.tsx"), /CustomersList/);
});

test("routes + nav", function () {
  assert.equal(SERVICE_HREF, "/service");
  assert.deepEqual(
    SERVICE_NAV.map(function (n) {
      return n.name;
    }),
    ["Dashboard", "Dispatch", "Customers", "Jobs", "Estimates", "Invoices", "Pricebook", "Reports", "Import", "Settings"]
  );
  assert.equal(SERVICE_DASHBOARD_HREF, "/service/dashboard");
  assert.equal(serviceNavActive("/service", SERVICE_DASHBOARD_HREF), true);
  assert.equal(serviceNavActive("/service/dashboard", SERVICE_DASHBOARD_HREF), true);
  assert.equal(serviceNavActive("/service/jobs", SERVICE_DASHBOARD_HREF), false);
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
    "app/lib/service/optionValue.ts",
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

test("settings and technician writes emit AUDIT_ACTIONS", function () {
  assert.match(read("app/api/service/settings/route.ts"), /AUDIT_ACTIONS\.SERVICE_SETTINGS_SAVE/);
  assert.match(read("app/api/service/technicians/route.ts"), /AUDIT_ACTIONS\.SERVICE_TECHNICIAN_CREATE/);
  assert.match(read("app/api/service/technicians/[id]/route.ts"), /AUDIT_ACTIONS\.SERVICE_TECHNICIAN_UPDATE/);
  assert.match(read("app/api/service/technicians/[id]/route.ts"), /AUDIT_ACTIONS\.SERVICE_TECHNICIAN_DELETE/);
  const actions = read("app/lib/audit/actions.ts");
  assert.match(actions, /SERVICE_SETTINGS_SAVE: "service\.settings\.save"/);
  assert.match(actions, /SERVICE_TECHNICIAN_CREATE: "service\.technician\.create"/);
  assert.match(read("app/components/service/ServiceShell.tsx"), /productName=\{SERVICE_PRODUCT_NAME\}/);
});
