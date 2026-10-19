import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setSessionAuthForTests } from "./auth/sessionTenant";
import { requireApiSessionTenant } from "./auth/sessionTenant";
import { PICK_ONE_TENANT, PICK_ONE_TENANT_STATUS } from "./tenantScopeConstants";
import { setTenantScopeReadersForTests } from "./tenant-scope";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function session() {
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
      allowedProducts: ["gl"],
      userType: "tenant_admin",
      slsmanCodes: [],
    },
  };
}

test.after(function () {
  setTenantScopeReadersForTests(null);
  setSessionAuthForTests(null);
});

test("GL budgets honors ?tenant=cpg and 400s only true combined", async function () {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [
        { id: CPG_ID, tag: "cpg", name: "CPG" },
        { id: BF_ID, tag: "bf", name: "BF" },
      ];
    },
    salesmanScopes: async function () {
      return [];
    },
    scopeReadable: async function () {
      return true;
    },
  });
  setSessionAuthForTests(async function () {
    return session();
  });
  const combined = await requireApiSessionTenant(new Request("http://local.test/api/gl/budgets"));
  assert.equal(combined.ok, false);
  if (!combined.ok) {
    const body = await combined.response.json();
    assert.equal(combined.response.status, PICK_ONE_TENANT_STATUS);
    assert.equal(body.error, PICK_ONE_TENANT);
  }
  const single = await requireApiSessionTenant(new Request("http://local.test/api/gl/budgets?tenant=cpg"));
  assert.equal(single.ok, true);
  if (single.ok) {
    assert.equal(single.tenant.tenantCompanyTag, "cpg");
    assert.equal(single.tenant.tenantId, CPG_ID);
  }
});
