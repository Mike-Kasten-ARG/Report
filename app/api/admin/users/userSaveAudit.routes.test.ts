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

type ScopeRow = { userType: string; slsmanCodes: string[] };

const auditCalls: { action?: string; summary?: string; before?: unknown; after?: unknown }[] = [];

let user = defaultUser();
let memberships: Membership[] = defaultMemberships();
let scopes: Record<string, ScopeRow> = {};
let membershipWriteError: Error | null = null;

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

function scopeKey(userId: string, tenantId: string) {
  return userId + ":" + tenantId;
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
    createUser: async function (opts: {
      username: string;
      isMaster?: boolean;
      email?: unknown;
    }) {
      user = {
        id: TARGET_USER,
        username: String(opts.username || "pat"),
        password_hash: "x",
        is_master: !!opts.isMaster,
        force_demo: false,
        active: true,
        email: opts.email == null ? null : String(opts.email),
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
    replaceMemberships: async function () {
      return memberships.slice();
    },
    setUserAllowedTabs: async function () {
      return TENANT_A;
    },
    replaceMembershipsDetailed: async function (
      _userId: string,
      items: { tenantId: string; role?: string; allowedTabs?: string[] | null }[]
    ) {
      if (membershipWriteError) throw membershipWriteError;
      const existingById: Record<string, Membership> = {};
      for (let i = 0; i < memberships.length; i++) existingById[memberships[i].tenantId] = memberships[i];
      memberships = items.map(function (item) {
        const prev = existingById[item.tenantId];
        return {
          tenantId: item.tenantId,
          tenantName: tenantName(item.tenantId),
          tenantCompanyTag: tenantTag(item.tenantId),
          role: item.role || (prev ? prev.role : "admin"),
          allowedTabs: item.allowedTabs === undefined ? (prev ? prev.allowedTabs : null) : item.allowedTabs,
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
    attachUserSalesmanScopes: async function (
      users: { id: string; memberships: Array<Membership & { userType?: string; slsmanCodes?: string[] }> }[]
    ) {
      return users.map(function (row) {
        return {
          ...row,
          memberships: row.memberships.map(function (m) {
            const scope = scopes[scopeKey(row.id, m.tenantId)];
            return {
              ...m,
              userType: scope ? scope.userType : "tenant_admin",
              slsmanCodes: scope ? scope.slsmanCodes.slice() : [],
            };
          }),
        };
      });
    },
    attachViewCostMarginToUsers: async function (users: unknown[]) {
      return users;
    },
    catalogPayload: function () {
      return {};
    },
    saveMembershipSalesmanScopes: async function (
      userId: string,
      items: { tenantId: string; userType?: unknown; slsmanCodes?: unknown }[]
    ) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].userType == null && items[i].slsmanCodes == null) continue;
        const userType = items[i].userType != null ? String(items[i].userType) : "tenant_admin";
        const codes: string[] = [];
        if (userType === "salesman" && Array.isArray(items[i].slsmanCodes)) {
          for (let j = 0; j < items[i].slsmanCodes.length; j++) {
            const code = String(items[i].slsmanCodes[j] == null ? "" : items[i].slsmanCodes[j]).trim();
            if (code) codes.push(code);
          }
        }
        scopes[scopeKey(userId, items[i].tenantId)] = { userType: userType, slsmanCodes: codes };
      }
    },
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
let POST: typeof import("./route").POST;

before(async function () {
  ({ PATCH } = await import("./[id]/route"));
  ({ POST } = await import("./route"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  user = defaultUser();
  memberships = defaultMemberships();
  scopes = {};
  membershipWriteError = null;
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

function masterAudits() {
  return auditCalls.filter(function (row) {
    return row.action === "user.master_change";
  });
}

function activeAudits() {
  return auditCalls.filter(function (row) {
    const summary = String(row.summary || "");
    return summary.indexOf("reactivated") >= 0 || summary.indexOf("deactivated") >= 0;
  });
}

async function patchUser(body: unknown) {
  asMaster();
  const res = await PATCH(jsonRequest(body), { params: { id: TARGET_USER } });
  assert.equal(res.status, 200);
  return res;
}

test("unchanged admin user save writes zero membership/master audit rows", async function () {
  await patchUser({
    email: "pat@example.com",
    isMaster: false,
    active: true,
    memberships: [{ tenantId: TENANT_A, role: "admin" }],
  });
  assert.equal(membershipAudits().length, 0);
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("grant master writes exactly one granted-master audit row", async function () {
  await patchUser({ isMaster: true });
  assert.equal(masterAudits().length, 1);
  assert.equal(masterAudits()[0].action, "user.master_change");
  assert.equal(masterAudits()[0].summary, "pat granted master");
  assert.deepEqual(masterAudits()[0].before, { isMaster: false });
  assert.deepEqual(masterAudits()[0].after, { isMaster: true });
  assert.equal(membershipAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("revoke master writes exactly one removed-master audit row", async function () {
  user.is_master = true;
  await patchUser({ isMaster: false });
  assert.equal(masterAudits().length, 1);
  assert.equal(masterAudits()[0].action, "user.master_change");
  assert.equal(masterAudits()[0].summary, "pat removed master");
  assert.deepEqual(masterAudits()[0].before, { isMaster: true });
  assert.deepEqual(masterAudits()[0].after, { isMaster: false });
  assert.equal(membershipAudits().length, 0);
});

test("reactivate writes exactly one reactivated audit row", async function () {
  user.active = false;
  await patchUser({ active: true });
  assert.equal(activeAudits().length, 1);
  assert.equal(activeAudits()[0].summary, "pat reactivated");
  assert.equal(membershipAudits().length, 0);
  assert.equal(masterAudits().length, 0);
});

test("membership grant writes exactly one membership audit row", async function () {
  await patchUser({
    memberships: [
      { tenantId: TENANT_A, role: "admin" },
      { tenantId: TENANT_B, role: "sales" },
    ],
  });
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].action, "user.membership_change");
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("membership revoke writes exactly one membership audit row", async function () {
  memberships = [
    {
      tenantId: TENANT_A,
      tenantName: "Acme",
      tenantCompanyTag: "acme",
      role: "admin",
      allowedTabs: null,
    },
    {
      tenantId: TENANT_B,
      tenantName: "Beta",
      tenantCompanyTag: "beta",
      role: "sales",
      allowedTabs: null,
    },
  ];
  await patchUser({ memberships: [{ tenantId: TENANT_A, role: "admin" }] });
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].action, "user.membership_change");
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(masterAudits().length, 0);
});

test("tabs-only membership change writes exactly one membership audit row", async function () {
  await patchUser({ memberships: [{ tenantId: TENANT_A, role: "admin", allowedTabs: ["sales"] }] });
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("scope-only membership change writes exactly one membership audit row", async function () {
  await patchUser({
    memberships: [{ tenantId: TENANT_A, role: "admin", userType: "salesman", slsmanCodes: ["07"] }],
  });
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("unchanged save carrying tabs and scope writes zero membership audit rows", async function () {
  await patchUser({
    email: "pat@example.com",
    isMaster: false,
    active: true,
    memberships: [
      {
        tenantId: TENANT_A,
        role: "admin",
        allowedTabs: null,
        userType: "tenant_admin",
        slsmanCodes: [],
      },
    ],
  });
  assert.equal(membershipAudits().length, 0);
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("isMaster plus membership change writes one master row and one membership row", async function () {
  await patchUser({
    isMaster: true,
    memberships: [
      { tenantId: TENANT_A, role: "admin" },
      { tenantId: TENANT_B, role: "sales" },
    ],
  });
  assert.equal(masterAudits().length, 1);
  assert.equal(masterAudits()[0].action, "user.master_change");
  assert.deepEqual(masterAudits()[0].before, { isMaster: false });
  assert.deepEqual(masterAudits()[0].after, { isMaster: true });
  assert.equal(membershipAudits().length, 1);
  assert.equal(membershipAudits()[0].action, "user.membership_change");
  assert.equal(membershipAudits()[0].summary, "Updated tenant memberships for pat");
  assert.equal(activeAudits().length, 0);
});

async function createUser(body: unknown) {
  asMaster();
  const res = await POST(
    new Request("http://local.test/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  assert.equal(res.status, 200);
  return res;
}

test("create with isMaster true writes exactly one master audit row", async function () {
  await createUser({
    username: "pat",
    password: "secret",
    isMaster: true,
  });
  assert.equal(masterAudits().length, 1);
  assert.equal(masterAudits()[0].action, "user.master_change");
  assert.equal(masterAudits()[0].summary, "pat granted master");
  assert.deepEqual(masterAudits()[0].before, { isMaster: false });
  assert.deepEqual(masterAudits()[0].after, { isMaster: true });
  assert.equal(membershipAudits().length, 0);
});

test("create with isMaster false writes zero master audit rows", async function () {
  await createUser({
    username: "pat",
    password: "secret",
    isMaster: false,
    tenantIds: [TENANT_A],
  });
  assert.equal(masterAudits().length, 0);
  assert.equal(membershipAudits().length, 0);
});

function bothMemberships(): Membership[] {
  return [
    {
      tenantId: TENANT_A,
      tenantName: "Acme",
      tenantCompanyTag: "acme",
      role: "admin",
      allowedTabs: null,
    },
    {
      tenantId: TENANT_B,
      tenantName: "Beta",
      tenantCompanyTag: "beta",
      role: "sales",
      allowedTabs: null,
    },
  ];
}

function snapTenantIds(payload: unknown): string[] {
  const row = payload as { memberships?: { tenantId?: string }[] } | null | undefined;
  const list = row && Array.isArray(row.memberships) ? row.memberships : [];
  return list.map(function (item) {
    return String(item && item.tenantId ? item.tenantId : "");
  });
}

test("tenantIds add writes exactly one membership audit row with DB before/after sets", async function () {
  await patchUser({ tenantIds: [TENANT_A, TENANT_B] });
  const rows = membershipAudits();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "user.membership_change");
  assert.equal(rows[0].summary, "Updated tenant memberships for pat");
  assert.deepEqual(snapTenantIds(rows[0].before), [TENANT_A]);
  assert.deepEqual(snapTenantIds(rows[0].after), [TENANT_A, TENANT_B]);
  const after = rows[0].after as { memberships: { tenantName: string; role: string }[] };
  assert.equal(after.memberships[1].tenantName, "Beta");
  assert.equal(after.memberships[1].role, "admin");
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("tenantIds remove writes exactly one membership audit row with DB before/after sets", async function () {
  memberships = bothMemberships();
  await patchUser({ tenantIds: [TENANT_A] });
  const rows = membershipAudits();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "user.membership_change");
  assert.equal(rows[0].summary, "Updated tenant memberships for pat");
  assert.deepEqual(snapTenantIds(rows[0].before), [TENANT_A, TENANT_B]);
  assert.deepEqual(snapTenantIds(rows[0].after), [TENANT_A]);
  const before = rows[0].before as { memberships: { tenantName: string; role: string }[] };
  assert.equal(before.memberships[1].tenantName, "Beta");
  assert.equal(before.memberships[1].role, "sales");
  assert.equal(masterAudits().length, 0);
});

test("unchanged tenantIds save writes zero membership audit rows", async function () {
  await patchUser({ tenantIds: [TENANT_A] });
  assert.equal(membershipAudits().length, 0);
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("reordered duplicate tenantIds with whitespace is a no-op audit", async function () {
  memberships = bothMemberships();
  await patchUser({ tenantIds: ["  " + TENANT_B + "  ", TENANT_A, TENANT_B, TENANT_A] });
  assert.equal(membershipAudits().length, 0);
  assert.equal(masterAudits().length, 0);
  assert.equal(activeAudits().length, 0);
});

test("failed tenantIds write writes zero membership audit rows", async function () {
  membershipWriteError = new Error("replace failed");
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    const res = await PATCH(jsonRequest({ tenantIds: [TENANT_A, TENANT_B] }), { params: { id: TARGET_USER } });
    assert.equal(res.status, 500);
  } finally {
    console.error = original;
  }
  assert.equal(membershipAudits().length, 0);
});

test("isMaster plus tenantIds change writes one master row and one membership row", async function () {
  await patchUser({
    isMaster: true,
    tenantIds: [TENANT_A, TENANT_B],
  });
  assert.equal(masterAudits().length, 1);
  assert.equal(masterAudits()[0].action, "user.master_change");
  assert.equal(masterAudits()[0].summary, "pat granted master");
  assert.deepEqual(masterAudits()[0].before, { isMaster: false });
  assert.deepEqual(masterAudits()[0].after, { isMaster: true });
  const rows = membershipAudits();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "user.membership_change");
  assert.equal(rows[0].summary, "Updated tenant memberships for pat");
  assert.deepEqual(snapTenantIds(rows[0].before), [TENANT_A]);
  assert.deepEqual(snapTenantIds(rows[0].after), [TENANT_A, TENANT_B]);
  assert.equal(activeAudits().length, 0);
});

