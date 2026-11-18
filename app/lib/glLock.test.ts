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
import { bindRequestTenantScope, resetRequestTenantScopeForTests } from "./auth/tenantRequestScope";
import {
  GL_FORBIDDEN,
  GL_ROLE_DENIED,
  glAllowedTenants,
  hasGlAccessFromMemberships,
  hasGlAccessFromSalesmanByTenant,
  isGlRestricted,
  safeHasGlAccessForSession,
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
import { refuseGl, runAskTool } from "./askTools";
import { askStarterCases, GL_ASK_CHIP } from "./askEval";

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
  resetRequestTenantScopeForTests();
});

function useSalesmanRows(
  rows: typeof QA_SALESMAN_ROWS | typeof MIXED_ROWS | [],
  extra?: { catalog?: Array<{ slsman: string; name?: string; tenantTag?: string }> }
) {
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
    salesmanCatalog:
      extra && extra.catalog
        ? async function () {
            return (extra.catalog || []).slice();
          }
        : undefined,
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
    assert.equal(result.status, 403, tools[i]);
    assert.equal(result.error, GL_ROLE_DENIED, tools[i]);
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
  const narrowed = buildTenantScope({
    tenants: [CPG, BF],
    salesmanByTenant: { cpg: ["14"], bf: ["14"] },
    mode: "combined",
  });
  assert.equal(
    refuseGl({
      request: req("/api/ask"),
      companyTag: "cpg",
      tenantScope: narrowed,
      year: "2026",
      month: "9",
      salesman: "14",
      branch: "",
      hasGlAccess: true,
    }),
    null,
    "admin JWT GL access wins over a sidebar salesman selection"
  );
  const roleDenied = refuseGl({
    request: req("/api/ask"),
    companyTag: "cpg",
    year: "2026",
    month: "9",
    salesman: "",
    branch: "",
    hasGlAccess: false,
  });
  assert.ok(roleDenied);
  assert.equal(roleDenied && roleDenied.ok, false);
  assert.equal(roleDenied && roleDenied.status, 403);
  assert.equal(roleDenied && roleDenied.error, GL_ROLE_DENIED);
});

test("admin / tenant_admin / Master ?salesman=14 still loads combined and single GL", async function () {
  const catalog = [
    { slsman: "14", name: "Fourteen", tenantTag: "cpg" },
    { slsman: "14", name: "Fourteen", tenantTag: "bf" },
    { slsman: "18", name: "Eighteen", tenantTag: "bf" },
  ];
  useSalesmanRows([], { catalog: catalog });
  setSessionAuthForTests(async function () {
    return { user: session({ userType: "tenant_admin", slsmanCodes: [], hasGlAccess: true }) };
  });
  const combined = await requireGlRead(req("/api/gl/overview", "salesman=14"));
  assert.equal(combined.ok, true);
  if (combined.ok) {
    assert.deepEqual(combined.load.tenantTags, ["bf", "cpg"]);
    assert.equal(combined.scope.mode, "combined");
    assert.equal(combined.scope.salesmanByTenant.bf, null);
    assert.equal(combined.scope.salesmanByTenant.cpg, null);
  }
  const single = await requireGlRead(req("/api/gl/statements", "kind=pl&tenant=cpg&salesman=14"));
  assert.equal(single.ok, true);
  if (single.ok) {
    assert.deepEqual(single.load.tenantTags, ["cpg"]);
  }

  useSalesmanRows(QA_SALESMAN_ROWS, { catalog: catalog });
  setSessionAuthForTests(async function () {
    return { user: session({ isMaster: true, userType: "tenant_admin", slsmanCodes: [], hasGlAccess: true }) };
  });
  const master = await requireGlRead(req("/api/gl/overview", "salesman=14"));
  assert.equal(master.ok, true, "Master sidebar salesman must not lock GL");
  if (master.ok) {
    assert.ok(master.load.tenantTags.length >= 1);
    assert.equal(master.scope.salesmanByTenant[master.load.tenantTags[0]], null);
  }
});

test("restricted salesman filtering on their own code is still 403", async function () {
  useSalesmanRows(QA_SALESMAN_ROWS, {
    catalog: [
      { slsman: "18", name: "BF Eighteen", tenantTag: "bf" },
      { slsman: "44", name: "CPG Forty Four", tenantTag: "cpg" },
    ],
  });
  setSessionAuthForTests(async function () {
    return {
      user: session({
        userType: "salesman",
        slsmanCodes: ["44"],
        hasGlAccess: false,
      }),
    };
  });
  const own = await requireGlRead(req("/api/gl/overview", "salesman=18"));
  assert.equal(own.ok, false);
  if (!own.ok) {
    assert.equal(own.response.status, 403);
    const body = await own.response.json();
    assert.equal(body.error, GL_FORBIDDEN);
  }
  const cpgOwn = await requireGlRead(req("/api/gl/statements", "kind=pl&tenant=cpg&salesman=44"));
  assert.equal(cpgOwn.ok, false);
  if (!cpgOwn.ok) assert.equal(cpgOwn.response.status, 403);
});

test("Ask peek of a salesman-narrowed admin scope does not lock GL", async function () {
  useSalesmanRows([]);
  setSessionAuthForTests(async function () {
    return { user: session({ userType: "tenant_admin", slsmanCodes: [], hasGlAccess: true }) };
  });
  bindRequestTenantScope({
    scope: buildTenantScope({
      tenants: [CPG, BF],
      salesmanByTenant: { cpg: ["14"], bf: ["14"] },
      mode: "combined",
    }),
    tenant: null,
  });
  const peeked = await requireGlRead(new Request("http://ask.local/api/gl/overview"));
  assert.equal(peeked.ok, true);
  if (peeked.ok) {
    assert.deepEqual(peeked.load.tenantTags, ["bf", "cpg"]);
    assert.equal(peeked.scope.mode, "combined");
  }
});

test("safeHasGlAccessForSession hides GL when the lookup throws", async function () {
  const hidden = await safeHasGlAccessForSession({
    tenants: [CPG, BF],
    loadRows: async function () {
      throw new Error("user_salesman_scope missing");
    },
  });
  assert.equal(hidden, false);
  const master = await safeHasGlAccessForSession({
    isMaster: true,
    tenants: [CPG, BF],
    loadRows: async function () {
      throw new Error("should not run");
    },
  });
  assert.equal(master, true);
});

test("askStarterCases hides the GL product sales YTD / quick ratio chip without GL access", function () {
  const open = askStarterCases({ hasGlAccess: true });
  assert.ok(
    open.some(function (row) {
      return row.chip === GL_ASK_CHIP;
    })
  );
  const hidden = askStarterCases({ hasGlAccess: false });
  assert.equal(
    hidden.some(function (row) {
      return row.chip === GL_ASK_CHIP || row.id === "gl-ratio";
    }),
    false
  );
  assert.equal(hidden.length, open.length - 1);
  const mike = read("app/components/AskMike.tsx");
  assert.match(mike, /askStarterCases\(\{ hasGlAccess:/);
  assert.match(mike, /GL_ROLE_DENIED/);
});

test("GL nav and home tiles hide for a fully restricted user; mixed still sees GL", function () {
  const locked = tabAccessFromUser({
    isMaster: false,
    allowedTabs: ["invoice-dash", "gl-dash", "ask-mike"],
    hasGlAccess: false,
  });
  assert.equal(canAccessTab(locked, "gl-dash"), false);
  assert.equal(canAccessTab(locked, "what-if-gl"), false);
  assert.equal(canAccessTab(locked, "invoice-dash"), true);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"], hasGlAccess: false }, "what-if-gl"), false);
  assert.equal(canAccessTab({ isMaster: false, allowedTabs: ["what-if"], hasGlAccess: true }, "what-if-gl"), true);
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
  assert.match(tools, /omitSalesman/);
  assert.match(tools, /path\.indexOf\("\/api\/gl\/"\) === 0/);
  assert.match(tools, /GL_ROLE_DENIED/);
  assert.equal((tools.match(/refuseGl\(ctx\)/g) || []).length >= 4, true);
  const scope = read("app/lib/glScope.ts");
  assert.match(scope, /applyGlTenantGate/);
  assert.match(scope, /glAllowedTenants/);
  assert.match(scope, /stripSalesmanQuery/);
  assert.match(scope, /ignorePeek: true/);
  const auth = read("auth.ts");
  assert.match(auth, /safeHasGlAccessForSession/);
  const askRoute = read("app/api/ask/route.ts");
  assert.match(askRoute, /hasGlAccess: ownGlAccess/);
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
