import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setSessionAuthForTests } from "./auth/sessionTenant";
import { setSelectTenantMembershipsForTests } from "./auth/tenantSelection";
import { TENANT_NOT_IN_MEMBERSHIPS } from "./tenant-scope";
import { FORBIDDEN_TENANT } from "./tenantScopeConstants";
import { requireApiTenantScope, setTenantScopeReadersForTests } from "./tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const WS_ID = "44444444-4444-4444-4444-444444444444";
const AFE_ID = "55555555-5555-5555-5555-555555555555";
const AA_ID = "66666666-6666-6666-6666-666666666666";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const MEMBERSHIPS = [
  { id: CPG_ID, tag: "cpg", name: "CPG" },
  { id: BF_ID, tag: "bf", name: "BF" },
];

const SELECT_MEMBERSHIPS = [
  { tenantId: CPG_ID, tenantCompanyTag: "cpg" },
  { tenantId: BF_ID, tenantCompanyTag: "bf" },
];

const PARAM_KEYS = ["tenant", "tenantId", "companyTag", "_tenant"] as const;
const FOREIGN = [
  { tag: "ws", id: WS_ID },
  { tag: "afe", id: AFE_ID },
  { tag: "aa", id: AA_ID },
];

function mtSession() {
  return {
    user: {
      userId: USER_ID,
      username: "mt_cpg_bf",
      isMaster: false,
      forceDemo: false,
      tenantId: CPG_ID,
      tenantCompanyTag: "cpg",
      tenantName: "CPG",
      tenantSelection: "all",
      allowedTenantIds: [CPG_ID, BF_ID],
      allowedTabs: null,
      allowedProducts: ["bi"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

function req(path: string, query = "", init?: RequestInit) {
  return new Request("http://local.test" + path + (query ? "?" + query : ""), init);
}

function bodyHasData(body: any): boolean {
  if (!body || typeof body !== "object") return false;
  if (Array.isArray(body) && body.length) return true;
  if (Array.isArray(body.customers) && body.customers.length) return true;
  if (Array.isArray(body.products) && body.products.length) return true;
  if (body.totalRevenue != null || body.ytd != null || body.kpis) return true;
  if (body.data && body.data !== null && typeof body.data === "object") return true;
  return false;
}

async function readRes(res: Response) {
  const json = await res.json().catch(function () {
    return {};
  });
  return { status: res.status, body: json };
}

test.before(function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return MEMBERSHIPS.slice();
    },
    salesmanScopes: async function () {
      return [];
    },
    productAccess: async function () {
      return ["bi"];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return mtSession();
  });
  setSelectTenantMembershipsForTests(async function () {
    return SELECT_MEMBERSHIPS.slice();
  });
});

test.after(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
  setSelectTenantMembershipsForTests(null);
});

const GET_PATHS = ["/api/kpis", "/api/top-customers", "/api/sales", "/api/executive-overview/core"];

test("mt_cpg_bf GET kpis/top-customers/sales/core 403s ws/afe/aa by tag and id with no data", async function () {
  const handlers: Record<string, (request: Request) => Promise<Response>> = {
    "/api/kpis": (await import("../api/kpis/route.ts")).GET as (request: Request) => Promise<Response>,
    "/api/top-customers": (await import("../api/top-customers/route.ts")).GET as (request: Request) => Promise<Response>,
    "/api/sales": (await import("../api/sales/route.ts")).GET as (request: Request) => Promise<Response>,
    "/api/executive-overview/core": (await import("../api/executive-overview/core/route.ts")).GET as (
      request: Request
    ) => Promise<Response>,
  };
  for (let p = 0; p < GET_PATHS.length; p++) {
    const path = GET_PATHS[p];
    const handler = handlers[path];
    for (let f = 0; f < FOREIGN.length; f++) {
      const foreign = FOREIGN[f];
      const values = [foreign.tag, foreign.id];
      for (let v = 0; v < values.length; v++) {
        for (let k = 0; k < PARAM_KEYS.length; k++) {
          const query = PARAM_KEYS[k] + "=" + encodeURIComponent(values[v]);
          const viaScope = await requireApiTenantScope(req(path, query));
          assert.equal(viaScope.ok, false, path + " " + query + " scope");
          if (!viaScope.ok) {
            const scoped = await readRes(viaScope.response);
            assert.equal(scoped.status, 403, path + " " + query + " scope status");
            assert.equal(scoped.body.error, TENANT_NOT_IN_MEMBERSHIPS);
            assert.equal(bodyHasData(scoped.body), false);
          }
          const viaRoute = await readRes(await handler(req(path, query)));
          assert.equal(viaRoute.status, 403, path + " " + query + " route status");
          assert.equal(viaRoute.body.error, TENANT_NOT_IN_MEMBERSHIPS);
          assert.equal(bodyHasData(viaRoute.body), false, path + " " + query + " leaked data");
        }
      }
    }
  }
});

test("mt_cpg_bf POST select-tenant ws/afe/aa is 403 and session stays CPG+BF", async function () {
  const { POST } = await import("../api/auth/select-tenant/route.ts");
  const snapshot = JSON.parse(JSON.stringify(mtSession()));
  const targets = ["ws", "afe", "aa", WS_ID, AFE_ID, AA_ID];
  for (let i = 0; i < targets.length; i++) {
    const before = JSON.parse(JSON.stringify(await (async function () {
      return mtSession();
    })()));
    const res = await readRes(
      await POST(
        req("/api/auth/select-tenant", "", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenantSelection: targets[i] }),
        })
      )
    );
    assert.equal(res.status, 403, "select-tenant " + targets[i]);
    assert.equal(res.body.error, FORBIDDEN_TENANT);
    assert.equal(res.body.ok, undefined);
    assert.notEqual(res.body.tenantId, targets[i]);
    const after = mtSession();
    assert.deepEqual(after.user.tenantId, snapshot.user.tenantId);
    assert.deepEqual(after.user.tenantSelection, snapshot.user.tenantSelection);
    assert.deepEqual(after.user.allowedTenantIds, snapshot.user.allowedTenantIds);
    assert.deepEqual(before.user, after.user);
    const scope = await requireApiTenantScope(req("/api/kpis"));
    assert.equal(scope.ok, true);
    if (scope.ok) {
      assert.equal(scope.scope.mode, "combined");
      assert.deepEqual(scope.scope.tenantTags, ["bf", "cpg"]);
    }
  }
});

test("mt_cpg_bf POST /api/ask with tenant=aa in the body is 403", async function () {
  const { POST } = await import("../api/ask/route.ts");
  const keys = ["tenant", "tenantId", "companyTag"];
  for (let i = 0; i < keys.length; i++) {
    const payload: Record<string, unknown> = { question: "What is YTD?" };
    payload[keys[i]] = "aa";
    const res = await readRes(
      await POST(
        req("/api/ask", "", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        })
      )
    );
    assert.equal(res.status, 403, "ask body " + keys[i] + "=aa");
    assert.equal(res.body.error, TENANT_NOT_IN_MEMBERSHIPS);
    assert.equal(bodyHasData(res.body), false);
    assert.equal(res.body.answer, undefined);
  }
});

test("case 46: missing session is 401 on kpis and select-tenant", async function () {
  setSessionAuthForTests(async function () {
    return null;
  });
  try {
    const kpis = await requireApiTenantScope(req("/api/kpis"));
    assert.equal(kpis.ok, false);
    if (!kpis.ok) {
      const body = await readRes(kpis.response);
      assert.equal(body.status, 401);
    }
    const { POST } = await import("../api/auth/select-tenant/route.ts");
    const select = await readRes(
      await POST(
        req("/api/auth/select-tenant", "", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenantSelection: CPG_ID }),
        })
      )
    );
    assert.equal(select.status, 401);
  } finally {
    setSessionAuthForTests(async function () {
      return mtSession();
    });
  }
});
