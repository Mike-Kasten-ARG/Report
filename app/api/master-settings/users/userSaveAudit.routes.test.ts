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

const auditCalls: { action?: string; summary?: string; before?: unknown; after?: unknown }[] = [];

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
    writeAuditEvent: async function (input: { action?: string; summary?: string; before?: unknown; after?: unknown }) {
      auditCalls.push({
        action: input.action,
        summary: input.summary,
        before: input.before,
        after: input.after,
      });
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
    createEndUser: async function (opts: { username: string }) {
      user = {
        id: TARGET_USER,
        username: String(opts.username || "pat"),
        password_hash: "x",
        is_master: false,
        force_demo: false,
        active: true,
        email: null,
      };
      return Object.assign({}, user);
    },
    findUserById: async function (userId: string) {
      return userId === user.id ? Object.assign({}, user) : null;
    },
    listMembershipTenants: async function () {
      return memberships.map(function (row) {
        return Object.assign({}, row);
      });
    },
    listUsersWithMemberships: async function () {
      return [];
    },
    listActiveTenants: async function () {
      return [];
    },
    resolveAdminUserEmailWrite: async function (opts: { email: unknown }) {
      const text = String(opts.email == null ? "" : opts.email).trim().toLowerCase();
      return text || null;
    },
    setUserEmail: async function (_userId: string, email: string | null) {
      user.email = email;
      return Object.assign({}, user);
    },
    setEndUserActive: async function (_userId: string, active: boolean) {
      user.active = !!active;
      return Object.assign({}, user);
    },
    setEndUserPassword: async function () {
      return Object.assign({}, user);
    },
    setEndUserAllowedTabs: async function () {
      return TENANT_A;
    },
    setEndUserMemberships: async function (_userId: string, tenantIds: string[], role?: string) {
      memberships = tenantIds.map(function (tenantId) {
        return {
          tenantId: tenantId,
          tenantName: tenantName(tenantId),
          tenantCompanyTag: tenantTag(tenantId),
          role: role || "admin",
          allowedTabs: null,
        };
      });
      return memberships.slice();
    },
  },
});

let POST: typeof import("./route").POST;
let PATCH: typeof import("./route").PATCH;

before(async function () {
  ({ POST, PATCH } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  user = defaultUser();
  memberships = defaultMemberships();
  auditCalls.length = 0;
});

function jsonRequest(method: string, body: unknown) {
  return new Request("http://local.test/api/master-settings/users", {
    method: method,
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

function masterAudits() {
  return auditCalls.filter(function (row) {
    return row.action === "user.master_change";
  });
}

test("master-settings membership-only change writes one membership row and zero master rows", async function () {
  asMaster();
  const res = await PATCH(
    jsonRequest("PATCH", {
      userId: TARGET_USER,
      tenantIds: [TENANT_A, TENANT_B],
    })
  );
  assert.equal(res.status, 200);
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].action, "user.membership_change");
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(masterAudits().length, 0);
});

test("master-settings isMaster in the body does not grant master or write a master row", async function () {
  asMaster();
  const res = await PATCH(jsonRequest("PATCH", { userId: TARGET_USER, isMaster: true }));
  assert.equal(res.status, 200);
  assert.equal(user.is_master, false);
  assert.equal(masterAudits().length, 0);
  assert.equal(membershipAudits().length, 0);
});

test("master-settings create cannot grant master even when isMaster is sent", async function () {
  asMaster();
  const res = await POST(
    jsonRequest("POST", {
      username: "pat",
      password: "secret",
      tenantIds: [TENANT_A],
      isMaster: true,
    })
  );
  assert.equal(res.status, 200);
  assert.equal(user.is_master, false);
  assert.equal(masterAudits().length, 0);
});
