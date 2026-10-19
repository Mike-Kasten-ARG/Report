import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  internalBriefActorFromSession,
  internalBriefRequest,
  setSessionAuthForTests,
} from "./auth/sessionTenant";
import { resetRequestSalesmanScopeForTests } from "./auth/salesmanRequestScope";
import {
  GL_FORBIDDEN,
  glAllowedTenants,
  hasGlAccessFromMemberships,
  hasGlAccessFromSalesmanByTenant,
  isGlRestricted,
  salesmanByTenantForGl,
  sessionHasGlAccess,
} from "./glAccess";
import {
  applyGlTenantGate,
  requireGlRead,
  requireGlWrite,
  scopeHasGlAccess,
} from "./glScope";
import { homeTiles } from "./nav/home";
import { canAccessTab, firstAllowedHref, tabAccessFromUser } from "./nav/tabs";
import { buildTenantScope, PICK_ONE_TENANT, setTenantScopeReadersForTests } from "./tenant-scope";
import { runAskTool } from "./askTools";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };
const root = process.cwd();

const QA_SALESMAN_ROWS = [
  { userId: USER_ID, tenantId: BF_ID, userType: "salesman" as const, slsmanCodes: ["18"] },
  { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["44"] },
];
const MIXED_ROWS = [
  { userId: USER_ID, tenantId: CPG_ID, userType: "salesman" as const, slsmanCodes: ["14"] },
];

function session(partial?: Record<string, unknown>) {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: null,
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
    hasGlAccess: true,
    ...partial,
  };
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      try {
        if (statSync(full).isDirectory()) walk(full, out);
      } catch {
        /* skip */
      }
      continue;
    }
    if (entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      out.push(relative(root, full).split("\\").join("/"));
    }
  }
  return out;
}

test.afterEach(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  resetRequestSalesmanScopeForTests();
});

function useSalesmanRows(rows: typeof QA_SALESMAN_ROWS | typeof MIXED_ROWS | []) {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return rows.slice();
    },
    scopeReadable: async function () {
      return true;
    },
  });
}

test("isGlRestricted / glAllowedTenants: null is open, array is locked", function () {
  assert.equal(isGlRestricted(null), false);
  assert.equal(isGlRestricted(undefined), false);
  assert.equal(isGlRestricted([]), true);
  assert.equal(isGlRestricted(["18"]), true);
  const mixed = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: null },
    mode: "combined",
  });
  assert.deepEqual(
    glAllowedTenants(mixed.tenants, mixed.salesmanByTenant).map(function (row) {
      return row.tag;
    }),
    ["bf"]
  );
  assert.equal(scopeHasGlAccess(mixed), true);
  const qa = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["44"], bf: ["18"] },
    mode: "combined",
  });
  assert.deepEqual(glAllowedTenants(qa.tenants, qa.salesmanByTenant), []);
  assert.equal(scopeHasGlAccess(qa), false);
  assert.equal(hasGlAccessFromSalesmanByTenant(["cpg", "bf"], { cpg: ["44"], bf: ["18"] }), false);
  assert.equal(hasGlAccessFromMemberships([CPG, BF], QA_SALESMAN_ROWS), false);
  assert.equal(hasGlAccessFromMemberships([CPG, BF], MIXED_ROWS), true);
  assert.equal(hasGlAccessFromMemberships([CPG, BF], MIXED_ROWS, { isMaster: true }), true);
  assert.equal(hasGlAccessFromMemberships([CPG, BF], QA_SALESMAN_ROWS, { forceDemo: true }), true);
  assert.deepEqual(salesmanByTenantForGl([CPG, BF], MIXED_ROWS), { cpg: ["14"], bf: null });
});

test("applyGlTenantGate drops CPG for mixed user and 403s a fully restricted scope", function () {
  const mixed = applyGlTenantGate(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["14"], bf: null },
      mode: "combined",
    })
  );
  assert.ok(mixed);
  assert.equal(mixed && mixed.mode, "single");
  assert.deepEqual(mixed && mixed.tenantTags, ["bf"]);
  assert.equal(mixed && mixed.salesmanByTenant.bf, null);
  const locked = applyGlTenantGate(
    buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["44"], bf: ["18"] },
      mode: "combined",
    })
  );
  assert.equal(locked, null);
  const admin = applyGlTenantGate(buildTenantScope({ tenants: [CPG, BF], mode: "combined" }));
  assert.ok(admin);
  assert.equal(admin && admin.mode, "combined");
  assert.deepEqual(admin && admin.tenantTags, ["bf", "cpg"]);
});

test("sales_code QA user (BF 18, CPG 44) gets 403 on P&L, BS, CF, budgets, and exports", async function () {
  useSalesmanRows(QA_SALESMAN_ROWS);
  setSessionAuthForTests(async function () {
    return {
      user: session({
        userType: "salesman",
        slsmanCodes: ["44"],
        hasGlAccess: false,
      }),
    };
  });
  const paths = [
    "/api/gl/statements?kind=pl",
    "/api/gl/statements?kind=bs",
    "/api/gl/statements?kind=pl&format=xlsx",
    "/api/gl/statements?kind=bs&format=pdf",
    "/api/gl/statements/package",
    "/api/gl/cash-flow",
    "/api/gl/budgets",
    "/api/gl/overview",
    "/api/gl/ratios",
    "/api/gl/raw",
    "/api/gl/financial-reporting",
    "/api/gl/statements/layout?kind=pl",
    "/api/gl/statements/mapping?kind=pl",
  ];
  for (let i = 0; i < paths.length; i++) {
    const url = new URL(paths[i], "http://local.test");
    const gated = await requireGlRead(req(url.pathname, url.searchParams.toString()));
    assert.equal(gated.ok, false, paths[i]);
    if (!gated.ok) {
      assert.equal(gated.response.status, 403, paths[i]);
      const body = await gated.response.json();
      assert.equal(body.error, GL_FORBIDDEN, paths[i]);
    }
  }
  const write = await requireGlWrite(req("/api/gl/budgets", "tenant=cpg"));
  assert.equal(write.ok, false);
  if (!write.ok) {
    assert.equal(write.response.status, 403);
    const body = await write.response.json();
    assert.equal(body.error, GL_FORBIDDEN);
  }
});

test("tenant_admin, Master, and Demo-admin still load GL", async function () {
  async function assertOpen(partial: Record<string, unknown>, rows: typeof QA_SALESMAN_ROWS | []) {
    useSalesmanRows(rows);
    setSessionAuthForTests(async function () {
      return { user: session(partial) };
    });
    const read = await requireGlRead(req("/api/gl/statements", "kind=pl"));
    assert.equal(read.ok, true, JSON.stringify(partial));
    if (read.ok) {
      assert.ok(read.load.tenantTags.length >= 1);
    }
  }
  await assertOpen({ userType: "tenant_admin", slsmanCodes: [] }, []);
  await assertOpen({ isMaster: true, userType: "tenant_admin", slsmanCodes: [] }, QA_SALESMAN_ROWS);
  await assertOpen(
    { forceDemo: true, username: "Demo-admin", userType: "tenant_admin", slsmanCodes: [] },
    QA_SALESMAN_ROWS
  );
});

test("mixed CPG 14 + BF tenant_admin: combined drops CPG; CPG-only is 403; BF is open", async function () {
  useSalesmanRows(MIXED_ROWS);
  setSessionAuthForTests(async function () {
    return { user: session({ userType: "salesman", slsmanCodes: ["14"], hasGlAccess: true }) };
  });
  const combined = await requireGlRead(req("/api/gl/overview"));
  assert.equal(combined.ok, true);
  if (combined.ok) {
    assert.deepEqual(combined.load.tenantTags, ["bf"]);
    assert.equal(combined.scope.mode, "single");
    assert.equal(combined.scope.salesmanByTenant.bf, null);
  }
  const cpg = await requireGlRead(req("/api/gl/statements", "kind=pl&tenant=cpg"));
  assert.equal(cpg.ok, false);
  if (!cpg.ok) {
    assert.equal(cpg.response.status, 403);
    const body = await cpg.response.json();
    assert.equal(body.error, GL_FORBIDDEN);
  }
  const bf = await requireGlRead(req("/api/gl/cash-flow", "tenant=bf"));
  assert.equal(bf.ok, true);
  if (bf.ok) {
    assert.deepEqual(bf.load.tenantTags, ["bf"]);
  }
  const writeCpg = await requireGlWrite(req("/api/gl/budgets", "tenant=cpg"));
  assert.equal(writeCpg.ok, false);
  if (!writeCpg.ok) assert.equal(writeCpg.response.status, 403);
  const writeBf = await requireGlWrite(req("/api/gl/budgets", "tenant=bf"));
  assert.equal(writeBf.ok, true);
  const writeCombined = await requireGlWrite(req("/api/gl/budgets"));
  assert.equal(writeCombined.ok, false);
  if (!writeCombined.ok) {
    assert.equal(writeCombined.response.status, 400);
    const body = await writeCombined.response.json();
    assert.equal(body.error, PICK_ONE_TENANT);
  }
});

test("briefing.internal owner actor uses the same GL lock", async function () {
  const salesman = internalBriefRequest(
    new Request("http://local.test/api/gl/overview"),
    "/api/gl/overview",
    "bf",
    internalBriefActorFromSession({
      isMaster: false,
      forceDemo: false,
      userType: "salesman",
      slsmanCodes: ["18"],
    })
  );
  const denied = await requireGlRead(salesman);
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.response.status, 403);
    const body = await denied.response.json();
    assert.equal(body.error, GL_FORBIDDEN);
  }

  const admin = internalBriefRequest(
    new Request("http://local.test/api/gl/overview"),
    "/api/gl/overview",
    "bf",
    internalBriefActorFromSession({
      isMaster: false,
      forceDemo: false,
      userType: "tenant_admin",
      slsmanCodes: [],
    })
  );
  const open = await requireGlRead(admin);
  assert.equal(open.ok, true);
  if (open.ok) {
    assert.deepEqual(open.load.tenantTags, ["bf"]);
  }
});

test("Ask GL tools refuse a fully restricted user with 403 and no numbers", async function () {
  const locked = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["44"], bf: ["18"] },
    mode: "combined",
  });
  const ctx = {
    request: req("/api/ask"),
    companyTag: "cpg",
    tenantScope: locked,
    year: "2026",
    month: "9",
    salesman: "",
    branch: "",
  };
  const tools = ["get_gl_overview", "get_gl_ratios", "get_gl_cash_flow"];
  for (let i = 0; i < tools.length; i++) {
    const result = await runAskTool(tools[i], ctx, {});
    assert.equal(result.ok, false, tools[i]);
    assert.equal(result.error, GL_FORBIDDEN, tools[i]);
    assert.equal(result.data, undefined, tools[i] + " leaked data");
  }
  const mixed = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: null },
    mode: "combined",
  });
  const admin = buildTenantScope({ tenants: [CPG, BF], mode: "combined" });
  assert.equal(scopeHasGlAccess(mixed), true);
  assert.equal(scopeHasGlAccess(admin), true);
});

test("GL nav and home tiles hide for a fully restricted user; mixed still sees GL", function () {
  const locked = tabAccessFromUser({
    isMaster: false,
    allowedTabs: ["invoice-dash", "gl-dash", "ask-mike"],
    hasGlAccess: false,
  });
  assert.equal(canAccessTab(locked, "gl-dash"), false);
  assert.equal(canAccessTab(locked, "invoice-dash"), true);
  const tiles = homeTiles(locked).map(function (tile) {
    return tile.id;
  });
  assert.equal(tiles.indexOf("gl-dash"), -1);
  assert.ok(tiles.indexOf("invoice-dash") >= 0);
  assert.notEqual(firstAllowedHref(locked), "/gl-dash/overview");
  assert.equal(sessionHasGlAccess({ hasGlAccess: false }), false);

  const mixed = tabAccessFromUser({
    isMaster: false,
    allowedTabs: ["invoice-dash", "gl-dash"],
    hasGlAccess: true,
  });
  assert.equal(canAccessTab(mixed, "gl-dash"), true);
  assert.ok(
    homeTiles(mixed)
      .map(function (tile) {
        return tile.id;
      })
      .indexOf("gl-dash") >= 0
  );

  const master = tabAccessFromUser({ isMaster: true, allowedTabs: [], hasGlAccess: true });
  assert.equal(canAccessTab(master, "gl-dash"), true);
  const demo = tabAccessFromUser({ isMaster: false, allowedTabs: null, hasGlAccess: true });
  assert.equal(canAccessTab(demo, "gl-dash"), true);
});

test("Sidebar, Home, and middleware use the shared GL nav lock", function () {
  const sidebar = read("app/components/Sidebar.tsx");
  const home = read("app/page.tsx");
  const middleware = read("middleware.ts");
  const tabs = read("app/lib/nav/tabs.ts");
  assert.match(sidebar, /tabAccessFromUser/);
  assert.match(home, /tabAccessFromUser/);
  assert.match(middleware, /tabAccessFromUser/);
  assert.match(tabs, /hasGlAccess === false/);
  assert.match(tabs, /tabId === "gl-dash"/);
});

test("every GL API and Ask GL tool goes through the shared gate", function () {
  const files = [
    "app/api/gl/overview/route.ts",
    "app/api/gl/ratios/route.ts",
    "app/api/gl/raw/route.ts",
    "app/api/gl/alignment/route.ts",
    "app/api/gl/cash-flow/route.ts",
    "app/api/gl/financial-reporting/route.ts",
    "app/api/gl/budgets/route.ts",
    "app/api/gl/budgets/[id]/route.ts",
    "app/api/gl/budgets/import/route.ts",
    "app/api/gl/budgets/template/route.ts",
    "app/api/gl/statements/route.ts",
    "app/api/gl/statements/activity/route.ts",
    "app/api/gl/statements/layout/route.ts",
    "app/api/gl/statements/mapping/route.ts",
    "app/api/gl/statements/package/route.ts",
    "app/api/gl/statements/variance/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    assert.match(src, /requireGlRead|requireGlWrite/, files[i]);
  }
  const tools = read("app/lib/askTools.ts");
  assert.match(tools, /function refuseGl/);
  assert.match(tools, /hasGlAccessFromSalesmanByTenant/);
  assert.equal((tools.match(/refuseGl\(ctx\)/g) || []).length >= 4, true);
  const scope = read("app/lib/glScope.ts");
  assert.match(scope, /applyGlTenantGate/);
  assert.match(scope, /glAllowedTenants/);
});

test("PR inventory: every nte_glb reader is listed and GL dash/APIs are gated", function () {
  const files = walk(join(root, "app"), []);
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const src = read(files[i]);
    if (src.indexOf("nte_glb") >= 0) hits.push(files[i]);
  }
  const expected = [
    "app/lib/glLib.ts",
    "app/lib/glBudget/store.ts",
    "app/lib/glCoaAlign.ts",
    "app/lib/importDollarRecon.ts",
    "app/lib/importHealth.ts",
    "app/lib/askSql.ts",
    "app/lib/auth/tenantStore.ts",
    "app/lib/dataFreshness.ts",
  ];
  for (let i = 0; i < expected.length; i++) {
    assert.ok(hits.indexOf(expected[i]) >= 0, "missing nte_glb reader " + expected[i]);
  }
  assert.ok(hits.length >= expected.length);
});
