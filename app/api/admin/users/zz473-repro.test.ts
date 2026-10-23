import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";

const TARGET_USER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const TENANT_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TENANT_B = "cccccccc-cccc-cccc-cccc-cccccccccccc";

type Membership = {
  tenantId: string;
  tenantName: string;
  tenantCompanyTag: string;
  role: string;
  allowedTabs: string[] | null;
};

const auditCalls: { action?: string; summary?: string }[] = [];

let user = defaultUser();
let memberships: Membership[] = defaultMemberships();

function defaultUser() {
  return {
    id: TARGET_USER,
    username: "pat",
    password_hash: "x",
    is_master: false,
    force_demo: false,
    active: true,
    email: "pat@example.com",
  };
}

function defaultMemberships(): Membership[] {
  return [
    {
      tenantId: TENANT_A,
      tenantName: "Acme",
      tenantCompanyTag: "acme",
      role: "admin",
      allowedTabs: null,
    },
  ];
}

function listedUser() {
  return {
    id: user.id,
    username: user.username,
    active: user.active,
    isMaster: user.is_master,
    email: user.email,
    memberships: memberships.slice(),
  };
}

function tenantName(tenantId: string) {
  if (tenantId === TENANT_B) return "Beta";
  return "Acme";
}

function tenantTag(tenantId: string) {
  if (tenantId === TENANT_B) return "beta";
  return "acme";
}

mock.module(new URL("../../../lib/audit/write.ts", import.meta.url).href, {
  namedExports: {
    writeAuditEvent: async function (input: { action?: string; summary?: string }) {
      auditCalls.push({ action: input.action, summary: input.summary });
    },
    ensureAuditSchema: async function () {},
    auditDbSetupError: function (e: { message?: string }) {
      return e && e.message ? e.message : "audit";
    },
    auditActorFromTenant: function () {
      return { actorUserId: null, actorUsername: "", tenantId: null };
    },
    auditActorFromMaster: function () {
      return { actorUserId: null, actorUsername: "", tenantId: null };
    },
  },
});

mock.module(new URL("../../../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    findUserById: async function (userId: string) {
      return userId === user.id ? Object.assign({}, user) : null;
    },
    listMembershipTenants: async function () {
      return memberships.map(function (row) {
        return Object.assign({}, row);
      });
    },
    listUsersWithMemberships: async function () {
      return [listedUser()];
    },
    listActiveTenants: async function () {
      return [];
    },
    setUserMasterFlag: async function (_userId: string, isMaster: boolean) {
      user.is_master = !!isMaster;
      return Object.assign({}, user);
    },
    setUserActive: async function (_userId: string, active: boolean) {
      user.active = !!active;
      return Object.assign({}, user);
    },
    setUserEmail: async function (_userId: string, email: string | null) {
      user.email = email;
      return Object.assign({}, user);
    },
    setUserPassword: async function () {
      return Object.assign({}, user);
    },
    setUserAllowedTabs: async function () {
      return TENANT_A;
    },
    replaceMembershipsDetailed: async function (
      _userId: string,
      items: { tenantId: string; role?: string; allowedTabs?: string[] | null }[]
    ) {
      memberships = items.map(function (item) {
        return {
          tenantId: item.tenantId,
          tenantName: tenantName(item.tenantId),
          tenantCompanyTag: tenantTag(item.tenantId),
          role: item.role || "admin",
          allowedTabs: item.allowedTabs == null ? null : item.allowedTabs,
        };
      });
      return memberships.slice();
    },
    resolveAdminUserEmailWrite: async function (opts: { email: unknown }) {
      const text = String(opts.email == null ? "" : opts.email).trim().toLowerCase();
      return text || null;
    },
  },
});

mock.module(new URL("../../../lib/admin/userMasterLoad.ts", import.meta.url).href, {
  namedExports: {
    attachUserSalesmanScopes: async function (users: unknown[]) {
      return users;
    },
    catalogPayload: function () {
      return {};
    },
    saveMembershipSalesmanScopes: async function () {},
    validateMembershipSalesmanScopes: async function () {},
    serializeListedUsers: function (users: unknown[]) {
      return users;
    },
    serializeTenants: function (tenants: unknown[]) {
      return tenants;
    },
  },
});

let PATCH: typeof import("./[id]/route").PATCH;

before(async function () {
  ({ PATCH } = await import("./[id]/route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  user = defaultUser();
  memberships = defaultMemberships();
  auditCalls.length = 0;
});

function jsonRequest(body: unknown) {
  return new Request("http://local.test/api/admin/users/" + TARGET_USER, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function asMaster() {
  setSessionAuthForTests(async function () {
    return { user: { userId: "master-1", username: "master", isMaster: true } };
  });
}

function membershipAudits() {
  return auditCalls.filter(function (row) {
    return String(row.summary || "").indexOf("Updated tenant memberships") >= 0;
  });
}

async function patchUser(body: unknown) {
  asMaster();
  const res = await PATCH(jsonRequest(body), { params: { id: TARGET_USER } });
  assert.equal(res.status, 200);
  return res;
}

test("REPRO M1: allowedTabs-only change in memberships editor", async function () {
  await patchUser({ memberships: [{ tenantId: TENANT_A, role: "admin", allowedTabs: ["sales"] }] });
  assert.equal(membershipAudits().length, 1);
});

test("REPRO M1: salesman-scope-only change", async function () {
  await patchUser({
    memberships: [{ tenantId: TENANT_A, role: "admin", userType: "salesman", slsmanCodes: ["07"] }],
  });
  assert.equal(auditCalls.length, 1);
  assert.equal(membershipAudits().length, 1);
});
