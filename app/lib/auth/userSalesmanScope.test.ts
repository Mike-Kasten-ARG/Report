import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { salesmanScopeFromSession } from "./salesmanFilter";
import { setSessionAuthForTests } from "./sessionTenant";
import { requireApiTenantScope, setTenantScopeReadersForTests } from "../tenant-scope";
import {
  ENSURE_RETRY_MS,
  SALESMAN_SCOPE_UNAVAILABLE,
  decideSessionSalesmanScope,
  ensureUserSalesmanScopeSchema,
  isSalesmanScopeUnavailableError,
  loadCrmHints,
  loadUserSalesmanScopes,
  resetUserSalesmanScopeEnsureForTests,
  resolveSessionSalesmanScope,
  saveUserSalesmanScope,
  setUserSalesmanScopeSqlForTests,
  shouldRetryEnsure,
} from "./userSalesmanScope";
import { SALESMAN_NEED_CODES } from "./salesmanFilter";
import { isClientError } from "../http/clientError";

const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

function denyNeverUnrestricted(decision: ReturnType<typeof decideSessionSalesmanScope>) {
  assert.equal(decision.action, "deny");
  if (decision.action === "deny") {
    assert.equal(decision.error, SALESMAN_SCOPE_UNAVAILABLE);
  }
  const session = salesmanScopeFromSession({
    userType: "salesman",
    slsmanCodes: [],
  });
  assert.equal(session.mode, "forced");
  assert.notEqual(session.mode, "unrestricted");
}

function sqlFromQueries(handler: (query: string) => unknown) {
  return function (strings: TemplateStringsArray) {
    return handler(String.raw({ raw: strings }));
  } as ReturnType<typeof setUserSalesmanScopeSqlForTests> extends infer _ ? any : never;
}

test.afterEach(function () {
  setUserSalesmanScopeSqlForTests(null);
  resetUserSalesmanScopeEnsureForTests();
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
});

test("failed ensure retries after a short backoff, not forever", function () {
  assert.equal(shouldRetryEnsure("unknown", 0, 0), true);
  assert.equal(shouldRetryEnsure("ok", 0, 10_000), false);
  assert.equal(shouldRetryEnsure("missing", 1_000, 1_000 + ENSURE_RETRY_MS - 1), false);
  assert.equal(shouldRetryEnsure("missing", 1_000, 1_000 + ENSURE_RETRY_MS), true);
});

test("table missing / permission denied never becomes unrestricted tenant_admin", function () {
  const missing = decideSessionSalesmanScope({
    tableReadable: false,
    existing: null,
    tenantId: TENANT,
    hints: { ok: true, crmRole: "salesperson", crmSlsmanCodes: ["CT"] },
  });
  denyNeverUnrestricted(missing);
  assert.equal(missing.action === "deny" && missing.reason, "scope_table");

  const denied = decideSessionSalesmanScope({
    tableReadable: false,
    existing: {
      userId: USER,
      tenantId: TENANT,
      userType: "salesman",
      slsmanCodes: ["CT"],
    },
    tenantId: TENANT,
    hints: { ok: true, crmRole: null, crmSlsmanCodes: [] },
  });
  denyNeverUnrestricted(denied);

  const master = decideSessionSalesmanScope({
    isMaster: true,
    tableReadable: false,
    existing: null,
    tenantId: TENANT,
    hints: { ok: false, error: "permission denied" },
  });
  assert.equal(master.action, "unrestricted");
});

test("CRM salesperson rows do not convert a missing scope row to Salesman", function () {
  const decided = decideSessionSalesmanScope({
    tableReadable: true,
    existing: null,
    tenantId: TENANT,
    hints: { ok: true, crmRole: "salesperson", crmSlsmanCodes: ["CT", "H"] },
  });
  assert.equal(decided.action, "unrestricted");
  if (decided.action === "unrestricted") {
    assert.equal(decided.userType, "tenant_admin");
    assert.deepEqual(decided.slsmanCodes, []);
  }
  const useRow = decideSessionSalesmanScope({
    tableReadable: true,
    existing: { userId: USER, tenantId: TENANT, userType: "salesman", slsmanCodes: ["H"] },
    tenantId: TENANT,
    hints: { ok: true, crmRole: "manager", crmSlsmanCodes: ["*"] },
  });
  assert.equal(useRow.action, "use_row");
  if (useRow.action === "use_row") {
    assert.equal(useRow.userType, "salesman");
    assert.deepEqual(useRow.slsmanCodes, ["H"]);
  }
});

test("ensure + resolve refuse login when the scope table is permission denied", async function () {
  let probes = 0;
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("user_salesman_scope") >= 0) {
        probes += 1;
        throw new Error("permission denied for table user_salesman_scope");
      }
      throw new Error("unexpected query " + query);
    })
  );
  assert.equal(await ensureUserSalesmanScopeSchema(), false);
  assert.equal(await ensureUserSalesmanScopeSchema(), false);
  assert.equal(probes, 1, "failed ensure is cached until backoff, not forever-ok");

  await assert.rejects(
    function () {
      return resolveSessionSalesmanScope({
        userId: USER,
        tenantId: TENANT,
        isMaster: false,
        forceDemo: false,
        username: "yb",
        membershipRole: "admin",
      });
    },
    function (e: unknown) {
      assert.equal(isSalesmanScopeUnavailableError(e), true);
      return true;
    }
  );
});

test("ensure + resolve refuse login when the scope table is missing", async function () {
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("CREATE TABLE") >= 0) {
        throw new Error("permission denied");
      }
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error('relation "user_salesman_scope" does not exist');
      }
      throw new Error("unexpected query " + query);
    })
  );
  assert.equal(await ensureUserSalesmanScopeSchema(), false);
  await assert.rejects(
    function () {
      return resolveSessionSalesmanScope({
        userId: USER,
        tenantId: TENANT,
        isMaster: false,
        forceDemo: false,
        username: "sales.rep",
      });
    },
    /AUTH_SALESMAN_SCOPE/
  );
});

test("loadCrmHints permission denied does not block Tenant Admin default", async function () {
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) return [];
      if (query.indexOf("FROM public.user_salesman_scope") >= 0) return [];
      if (query.indexOf("crm_user_salesman") >= 0) {
        throw new Error("permission denied for table crm_user_salesman");
      }
      throw new Error("unexpected query " + query);
    })
  );
  const hints = await loadCrmHints(USER, TENANT);
  assert.equal(hints.ok, false);
  const session = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: false,
    forceDemo: false,
    username: "manager",
    membershipRole: "admin",
  });
  assert.equal(session.userType, "tenant_admin");
  assert.deepEqual(session.slsmanCodes, []);
});

test("yb, Demo, manager, and Master stay Tenant Admin even with CRM salesperson codes", async function () {
  const crmSalesperson = [{ slsman: "CT", role: "salesperson" }, { slsman: "H", role: "salesperson" }];
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) return [];
      if (query.indexOf("FROM public.user_salesman_scope") >= 0) return [];
      if (query.indexOf("crm_user_salesman") >= 0) return crmSalesperson;
      throw new Error("unexpected query " + query);
    })
  );

  const yb = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: false,
    forceDemo: false,
    username: "yb",
    membershipRole: "admin",
  });
  assert.equal(yb.userType, "tenant_admin");
  assert.deepEqual(yb.slsmanCodes, []);

  const manager = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: false,
    forceDemo: false,
    username: "manager",
    membershipRole: "finance",
  });
  assert.equal(manager.userType, "tenant_admin");
  assert.deepEqual(manager.slsmanCodes, []);

  const demo = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: false,
    forceDemo: true,
    username: "Demo",
  });
  assert.equal(demo.userType, "tenant_admin");
  assert.deepEqual(demo.slsmanCodes, []);

  const master = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: true,
    forceDemo: false,
    username: "master",
  });
  assert.equal(master.userType, "tenant_admin");
  assert.deepEqual(master.slsmanCodes, []);

  const src = readFileSync(join(process.cwd(), "app/lib/auth/userSalesmanScope.ts"), "utf8");
  assert.doesNotMatch(src, /action: "migrate"/);
  assert.match(src, /crm_user_salesman never auto-converts anyone to Salesman/);
});

test("master and demo stay unrestricted even when the scope table is down", async function () {
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function () {
      throw new Error("permission denied");
    })
  );
  const master = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: true,
    forceDemo: false,
    username: "master",
  });
  assert.equal(master.userType, "tenant_admin");
  assert.deepEqual(master.slsmanCodes, []);
  const demo = await resolveSessionSalesmanScope({
    userId: USER,
    tenantId: TENANT,
    isMaster: false,
    forceDemo: true,
    username: "Demo",
  });
  assert.equal(demo.userType, "tenant_admin");
});

const CPG = { id: TENANT, tag: "cpg", name: "CPG" };

function scopedSession() {
  return {
    userId: USER,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: TENANT,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [TENANT],
    allowedTabs: null,
    allowedProducts: null,
    userType: "tenant_admin",
    slsmanCodes: [],
    salesmanScope: { mode: "unrestricted" as const, userType: "tenant_admin" as const, assignedCodes: [] },
  };
}

function installLiveSalesmanScopeReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
    },
  });
  setSessionAuthForTests(async function () {
    return { user: scopedSession() };
  });
}

test("loadUserSalesmanScopes throws on permission error and on DROP after a cached readable check", async function () {
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) return [];
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error("permission denied for table user_salesman_scope");
      }
      throw new Error("unexpected query " + query);
    })
  );
  assert.equal(await ensureUserSalesmanScopeSchema(), true, "probe cached as readable");
  await assert.rejects(
    function () {
      return loadUserSalesmanScopes(USER);
    },
    function (e: unknown) {
      assert.equal(isSalesmanScopeUnavailableError(e), true);
      return true;
    }
  );

  resetUserSalesmanScopeEnsureForTests();
  let probes = 0;
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) {
        probes += 1;
        return [];
      }
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error('relation "user_salesman_scope" does not exist');
      }
      throw new Error("unexpected query " + query);
    })
  );
  assert.equal(await ensureUserSalesmanScopeSchema(), true);
  assert.equal(await ensureUserSalesmanScopeSchema(), true);
  assert.equal(probes, 1, "readable check stays cached until DROP is observed on read");
  await assert.rejects(
    function () {
      return loadUserSalesmanScopes(USER);
    },
    function (e: unknown) {
      assert.equal(isSalesmanScopeUnavailableError(e), true);
      return true;
    }
  );
});

test("loadUserSalesmanScopes with no rows stays unrestricted; errors are a non-200 on scoped routes", async function () {
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("user_salesman_scope") >= 0) return [];
      throw new Error("unexpected query " + query);
    })
  );
  installLiveSalesmanScopeReaders();
  const none = await loadUserSalesmanScopes(USER);
  assert.deepEqual(none, []);
  const ok = await requireApiTenantScope(new Request("http://local.test/api/kpis"));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.scope.salesmanByTenant.cpg, null);
  }

  resetUserSalesmanScopeEnsureForTests();
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) return [];
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error("permission denied for table user_salesman_scope");
      }
      throw new Error("unexpected query " + query);
    })
  );
  installLiveSalesmanScopeReaders();
  const denied = await requireApiTenantScope(new Request("http://local.test/api/kpis"));
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.notEqual(denied.response.status, 200);
    assert.equal(denied.response.status, 403);
  }

  resetUserSalesmanScopeEnsureForTests();
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("LIMIT 0") >= 0) return [];
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error('relation "user_salesman_scope" does not exist');
      }
      throw new Error("unexpected query " + query);
    })
  );
  installLiveSalesmanScopeReaders();
  assert.equal(await ensureUserSalesmanScopeSchema(), true);
  const dropped = await requireApiTenantScope(new Request("http://local.test/api/kpis"));
  assert.equal(dropped.ok, false);
  if (!dropped.ok) {
    assert.notEqual(dropped.response.status, 200);
    assert.equal(dropped.response.status, 403);
  }

  resetUserSalesmanScopeEnsureForTests();
  setUserSalesmanScopeSqlForTests(
    sqlFromQueries(function (query) {
      if (query.indexOf("user_salesman_scope") >= 0) {
        throw new Error("permission denied for table user_salesman_scope");
      }
      throw new Error("unexpected query " + query);
    })
  );
  await assert.rejects(
    function () {
      return loadUserSalesmanScopes(USER);
    },
    function (e: unknown) {
      assert.equal(isSalesmanScopeUnavailableError(e), true);
      return true;
    }
  );
});

test("saveUserSalesmanScope throws a typed 400 when a salesman has no codes", async function () {
  await assert.rejects(
    function () {
      return saveUserSalesmanScope({
        userId: USER,
        tenantId: TENANT,
        userType: "salesman",
        slsmanCodes: [],
        availableCodes: ["CT"],
      });
    },
    function (e: unknown) {
      assert.equal(isClientError(e), true);
      assert.equal((e as { status: number }).status, 400);
      assert.equal((e as Error).message, SALESMAN_NEED_CODES);
      return true;
    }
  );
});

test("login and JWT refuse AUTH_SALESMAN_SCOPE instead of signing a tenant_admin session", function () {
  const auth = readFileSync(join(process.cwd(), "auth.ts"), "utf8");
  assert.match(auth, /AUTH_SALESMAN_SCOPE/);
  const actions = readFileSync(join(process.cwd(), "app/login/actions.ts"), "utf8");
  assert.match(actions, /LOGIN_FAILED_MESSAGE/);
  assert.doesNotMatch(actions, /error:\s*"AUTH_SALESMAN_SCOPE"/);
  const page = readFileSync(join(process.cwd(), "app/login/page.tsx"), "utf8");
  assert.match(page, /LOGIN_FAILED_MESSAGE/);
  assert.doesNotMatch(page, /user_salesman_scope can be read/);
  const src = readFileSync(join(process.cwd(), "app/lib/auth/userSalesmanScope.ts"), "utf8");
  assert.match(src, /shouldRetryEnsure/);
  assert.doesNotMatch(src, /if \(ensureState === "missing"\) return false;/);
});
