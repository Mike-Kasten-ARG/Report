import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TENANT_DISPLAY_YB,
  TENANT_SLUG_YB,
  isYbSlug,
  parseTenantList,
  selectedTenantId,
  tenantDisplayLabel,
  tenantLabelFromSession,
  sidebarFooterTenantLabel,
  tenantUiLabel,
  tenantListHasId,
  uniqueTenantsById,
  tenantsForFilterSelect,
  tenantsFromSession,
  tenantSwitcherSelectPromptVisible,
  toFilterTenant,
  querySuffix,
  sessionTenantOpts,
  parseAuthTenantsPayload,
  authTenantsPayload,
} from "./tenantFilter";
import { ALL_TENANTS_SELECTION, applyTenantToSearchParams } from "../tenantScopeConstants";

test("YB slug maps to Y&B and never Hermes or raw YB", function () {
  assert.equal(TENANT_SLUG_YB, "yb");
  assert.equal(TENANT_DISPLAY_YB, "Y&B");
  assert.equal(isYbSlug("YB"), true);
  assert.equal(isYbSlug("yb"), true);
  assert.equal(isYbSlug(" yb "), true);
  assert.equal(tenantDisplayLabel({ companyTag: "yb", name: "Hermes" }), "Y&B");
  assert.equal(tenantDisplayLabel({ companyTag: "YB", name: "YB" }), "Y&B");
  assert.equal(tenantDisplayLabel({ slug: "yb", name: "Hermes" }), "Y&B");
  assert.equal(tenantDisplayLabel({ name: "YB" }), "Y&B");
  assert.equal(tenantDisplayLabel({ companyTag: "yb" }), "Y&B");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb", name: "Hermes" }), "Hermes");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb" }), "YB");
  assert.notEqual(tenantDisplayLabel({ companyTag: "yb" }), "yb");
});

test("non-YB tenants use the company name and skip Hermes", function () {
  assert.equal(tenantDisplayLabel({ companyTag: "acme", name: "Acme Lighting" }), "Acme Lighting");
  assert.equal(tenantDisplayLabel({ companyTag: "nte", name: "Hermes" }), "NTE");
  assert.equal(tenantDisplayLabel({ name: "Hermes" }), "Tenant");
  assert.equal(tenantDisplayLabel({}), "Tenant");
});

test("tenantUiLabel maps membership rows and prefers stamped displayLabel", function () {
  assert.equal(tenantUiLabel({ companyTag: "yb", name: "Hermes" }), "Y&B");
  assert.equal(tenantUiLabel({ tenantName: "Hermes", tenantCompanyTag: "yb" }), "Y&B");
  assert.equal(tenantUiLabel({ displayLabel: "Y&B", name: "Hermes" }), "Y&B");
  assert.equal(tenantUiLabel({ name: "Acme Lighting", companyTag: "acme" }), "Acme Lighting");
});

test("toFilterTenant stamps displayLabel Y&B on yb company_tag", function () {
  const row = toFilterTenant({
    id: "57baba9b-11f3-4fb2-af43-a0354a48421b",
    name: "Hermes",
    company_tag: "yb",
  });
  assert.equal(row.id, "57baba9b-11f3-4fb2-af43-a0354a48421b");
  assert.equal(row.companyTag, "yb");
  assert.equal(row.name, "Hermes");
  assert.equal(row.displayLabel, "Y&B");
});

test("selectedTenantId reads session.user.tenantId", function () {
  assert.equal(selectedTenantId(null), "");
  assert.equal(selectedTenantId({ tenantId: "  abc  " }), "abc");
  assert.equal(selectedTenantId({ tenantId: null }), "");
});

test("tenant switcher Select a tenant prompt is only for an empty selection", function () {
  assert.equal(tenantSwitcherSelectPromptVisible(""), true);
  assert.equal(tenantSwitcherSelectPromptVisible(null), true);
  assert.equal(tenantSwitcherSelectPromptVisible(undefined), true);
  assert.equal(tenantSwitcherSelectPromptVisible("   "), true);
  assert.equal(tenantSwitcherSelectPromptVisible(ALL_TENANTS_SELECTION), false);
  assert.equal(tenantSwitcherSelectPromptVisible("all"), false);
  assert.equal(tenantSwitcherSelectPromptVisible("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"), false);
});

test("tenantLabelFromSession uses Y&B for the yb session tag", function () {
  assert.equal(
    tenantLabelFromSession({
      tenantId: "t1",
      tenantName: "Hermes",
      tenantCompanyTag: "yb",
    }),
    "Y&B"
  );
  assert.equal(tenantLabelFromSession({}), "");
  assert.equal(
    tenantLabelFromSession({
      tenantId: "t-bf",
      tenantName: "BF",
      tenantCompanyTag: "bf",
      tenantSelection: "all",
    }),
    "All my tenants"
  );
});

test("sidebarFooterTenantLabel uses the selected tenant, not All my tenants", function () {
  const tenants = [
    { id: "t-cpg", companyTag: "cpg", name: "CPG" },
    { id: "t-bf", companyTag: "bf", name: "BF" },
  ];
  assert.equal(
    sidebarFooterTenantLabel({
      selectedTenantId: "cpg",
      tenants: tenants,
      sessionLabel: "All my tenants",
    }),
    "CPG"
  );
  assert.equal(
    sidebarFooterTenantLabel({
      selectedTenantId: "all",
      tenants: tenants,
      sessionLabel: "All my tenants",
    }),
    "All my tenants"
  );
});

test("uniqueTenantsById drops duplicate tenant ids", function () {
  const listed = uniqueTenantsById([
    { id: "t-cpg", companyTag: "cpg", name: "CPG", displayLabel: "CPG" },
    { id: "t-cpg", companyTag: "cpg", name: "cpg", displayLabel: "cpg" },
    { id: "t-bf", companyTag: "bf", name: "BF", displayLabel: "BF" },
  ]);
  assert.equal(listed.length, 2);
  assert.equal(listed[0].id, "t-cpg");
  assert.equal(listed[1].id, "t-bf");
  const parsed = parseTenantList([
    { id: "t-cpg", name: "CPG", companyTag: "cpg" },
    { id: "t-cpg", name: "cpg", companyTag: "cpg" },
  ]);
  assert.equal(parsed.length, 1);
  assert.equal(tenantListHasId(parsed, "cpg"), true);
  assert.equal(tenantListHasId(parsed, "t-cpg"), true);
  assert.equal(tenantListHasId(parsed, "bf"), false);
});

test("parseTenantList and tenantsFromSession accept Coder 3 session/API shapes", function () {
  const fromApi = parseTenantList([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { tenantId: "t2", tenantName: "Acme", tenantCompanyTag: "acme" },
  ]);
  assert.equal(fromApi.length, 2);
  assert.equal(fromApi[0].displayLabel, "Y&B");
  assert.equal(fromApi[1].displayLabel, "Acme");
  assert.deepEqual(tenantsFromSession({ tenants: [] }), []);
  const fromSession = tenantsFromSession({
    tenantId: "t-yb",
    tenants: [{ id: "t-yb", companyTag: "YB", name: "Hermes" }],
  });
  assert.equal(fromSession.length, 1);
  assert.equal(fromSession[0].displayLabel, "Y&B");
});

test("sessionTenantOpts keeps a 3-tenant membership payload without extras", function () {
  const opts = sessionTenantOpts([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { tenantId: "t-a", tenantName: "Acme Lighting", tenantCompanyTag: "acme" },
    { id: "t-b", name: "Beta Supply", company_tag: "beta" },
    { name: "missing-id" },
  ]);
  assert.equal(opts.length, 3);
  assert.deepEqual(opts, [
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
    { id: "t-b", name: "Beta Supply", companyTag: "beta" },
  ]);
});

test("querySuffix stamps _tenant so dashboard fetches refetch on tenant switch", function () {
  const params = new URLSearchParams("year=2024&month=3");
  assert.equal(querySuffix(params, ""), "?year=2024&month=3");
  assert.equal(querySuffix(params, "t-yb"), "?year=2024&month=3&tenant=t-yb&_tenant=t-yb");
  const withOld = new URLSearchParams("year=2024&_tenant=old");
  assert.equal(querySuffix(withOld, "t-new"), "?year=2024&tenant=t-new&_tenant=t-new");
});

test("Master tenant switch updates tenant and strips leftover sibling keys", function () {
  const leftover = new URLSearchParams(
    "year=2026&month=9&tenant=old-id&tenantId=old-id&companyTag=aa&_tenant=old-id"
  );
  applyTenantToSearchParams(leftover, "new-id");
  assert.equal(leftover.get("tenant"), "new-id");
  assert.equal(leftover.get("tenantId"), null);
  assert.equal(leftover.get("companyTag"), null);
  assert.equal(leftover.get("_tenant"), null);
  assert.equal(leftover.get("year"), "2026");
  assert.equal(leftover.get("month"), "9");
  applyTenantToSearchParams(leftover, "all");
  assert.equal(leftover.get("tenant"), null);
  assert.equal(leftover.toString(), "year=2026&month=9");
  const fromSiblings = new URLSearchParams("tenantId=alpha&companyTag=aa&_tenant=alpha");
  applyTenantToSearchParams(fromSiblings, "beta");
  assert.equal(fromSiblings.toString(), "tenant=beta");
  const fetches = querySuffix(
    new URLSearchParams("year=2026&tenantId=alpha&companyTag=aa"),
    "beta"
  );
  assert.equal(fetches, "?year=2026&tenant=beta&_tenant=beta");
});

test("GET /api/auth/tenants 3-tenant membership payload is membership-only with Y&B", function () {
  const payload = {
    tenants: [
      { id: "t-yb", name: "Hermes", companyTag: "yb" },
      { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
      { id: "t-b", name: "Beta Supply", companyTag: "beta" },
    ],
    tenantIds: ["t-yb", "t-a", "t-b"],
    activeTenantId: "t-yb",
    activeTenant: { id: "t-yb", name: "Hermes", companyTag: "yb" },
    isMaster: false,
  };
  const listed = parseAuthTenantsPayload(payload);
  assert.equal(listed.length, 3);
  assert.equal(listed[0].displayLabel, "Y&B");
  assert.deepEqual(
    listed.map(function (t) {
      return t.id;
    }),
    ["t-yb", "t-a", "t-b"]
  );
  const serialized = authTenantsPayload({
    tenants: listed,
    selectedTenantId: "t-yb",
    isMaster: false,
  });
  assert.deepEqual(serialized.tenantIds, ["t-yb", "t-a", "t-b"]);
  assert.equal(serialized.activeTenantId, "t-yb");
  assert.equal(serialized.selectedTenantId, "t-yb");
  assert.equal(serialized.activeTenant && serialized.activeTenant.displayLabel, "Y&B");
  assert.equal(serialized.isMaster, false);
  assert.equal(
    listed.some(function (t) {
      return t.id === "t-all";
    }),
    false
  );
});

test("tenantsForFilterSelect is membership-only once listed; session is a loading placeholder", function () {
  const session = { tenantId: "t-yb", tenantName: "Hermes", tenantCompanyTag: "yb" };
  const loading = tenantsForFilterSelect([], session);
  assert.equal(loading.length, 1);
  assert.equal(loading[0].id, "t-yb");
  assert.equal(loading[0].displayLabel, "Y&B");

  const memberships = parseTenantList([
    { id: "t-yb", name: "Hermes", companyTag: "yb" },
    { id: "t-a", name: "Acme Lighting", companyTag: "acme" },
    { id: "t-b", name: "Beta Supply", companyTag: "beta" },
  ]);
  assert.equal(memberships.length, 3);
  assert.equal(memberships[0].displayLabel, "Y&B");
  const listed = tenantsForFilterSelect(memberships, session);
  assert.equal(listed.length, 3);
  assert.deepEqual(
    listed.map(function (t) {
      return t.id;
    }),
    ["t-yb", "t-a", "t-b"]
  );

  const foreign = { tenantId: "t-all", tenantName: "Everyone", tenantCompanyTag: "all" };
  const onlyMemberships = tenantsForFilterSelect(memberships, foreign);
  assert.equal(onlyMemberships.length, 3);
  assert.equal(
    onlyMemberships.some(function (t) {
      return t.id === "t-all";
    }),
    false
  );
});

function walkUiFiles(dir: string, out: string[] = []): string[] {
  const names = readdirSync(dir);
  for (let i = 0; i < names.length; i++) {
    const p = join(dir, names[i]);
    const st = statSync(p);
    if (st.isDirectory()) {
      walkUiFiles(p, out);
      continue;
    }
    if (names[i].endsWith(".tsx") || names[i] === "contactsEmpty.ts") out.push(p);
  }
  return out;
}

test("app UI files never contain user-facing Hermes copy", function () {
  const here = dirname(fileURLToPath(import.meta.url));
  const appRoot = join(here, "../..");
  const files = walkUiFiles(appRoot);
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (/hermes/i.test(readFileSync(files[i], "utf8"))) hits.push(files[i].slice(appRoot.length + 1));
  }
  assert.deepEqual(hits, []);
});

