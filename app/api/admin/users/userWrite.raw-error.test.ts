import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";
import { clientError, PUBLIC_SETUP_MESSAGE } from "../../../lib/http/curatedRouteError";
import { ADMIN_USER_CLIENT_400, ADMIN_USER_CLIENT_404 } from "../../../lib/admin/userEmailWrite";
import { SELF_USER_WRITE_ERROR } from "../../../lib/auth/fieldPermissions";
import { SALESMAN_NEED_CODES, salesmanUnknownCodeMessage } from "../../../lib/auth/salesmanFilter";
import {
  resetUserSalesmanScopeEnsureForTests,
  setUserSalesmanScopeSqlForTests,
} from "../../../lib/auth/userSalesmanScope";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const PERMISSION = "permission denied for table users";
const TARGET = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const TENANT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

function boom() {
  return Promise.reject(throwBox.err);
}

const userBox: {
  findUserById: (id: string) => Promise<unknown>;
  findActiveTenantById: (id: string) => Promise<unknown>;
  listInactiveMembershipTenantIds: (id: string) => Promise<string[]>;
} = {
  findUserById: boom,
  findActiveTenantById: async function () {
    return null;
  },
  listInactiveMembershipTenantIds: async function () {
    return [];
  },
};

mock.module(new URL("../../../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    createUser: boom,
    createEndUser: boom,
    findUserById: function (id: string) {
      return userBox.findUserById(id);
    },
    findActiveTenantById: function (id: string) {
      return userBox.findActiveTenantById(id);
    },
    listInactiveMembershipTenantIds: function (id: string) {
      return userBox.listInactiveMembershipTenantIds(id);
    },
    listActiveTenants: async function () {
      return [];
    },
    listMembershipTenants: async function () {
      return [];
    },
    listUsersWithMemberships: async function () {
      return [];
    },
    replaceMemberships: async function () {},
    replaceMembershipsDetailed: async function () {},
    resolveAdminUserEmailWrite: async function (opts: { email?: unknown }) {
      return opts.email == null ? null : String(opts.email);
    },
    setUserActive: boom,
    setUserAllowedTabs: boom,
    setUserEmail: boom,
    setUserPassword: boom,
    setUserMasterFlag: boom,
    setEndUserActive: boom,
    setEndUserAllowedTabs: boom,
    setEndUserMemberships: boom,
    setEndUserPassword: boom,
  },
});

let adminPost: typeof import("./route").POST;
let adminPatch: typeof import("./route").PATCH;
let adminIdPatch: typeof import("./[id]/route").PATCH;
let masterPost: typeof import("../../master-settings/users/route").POST;
let masterPatch: typeof import("../../master-settings/users/route").PATCH;

before(async function () {
  ({ POST: adminPost, PATCH: adminPatch } = await import("./route.ts"));
  ({ PATCH: adminIdPatch } = await import("./[id]/route.ts"));
  ({ POST: masterPost, PATCH: masterPatch } = await import("../../master-settings/users/route.ts"));
});

afterEach(function () {
  setSessionAuthForTests(null);
  throwBox.err = new Error(SENTINEL);
  userBox.findUserById = boom;
  userBox.findActiveTenantById = async function () {
    return null;
  };
  userBox.listInactiveMembershipTenantIds = async function () {
    return [];
  };
  setUserSalesmanScopeSqlForTests(null);
  resetUserSalesmanScopeEnsureForTests();
});

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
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

async function assertNoLeak(res: Response, status: number, error: string) {
  const body = await res.json();
  const dumped = JSON.stringify(body);
  assert.equal(res.status, status);
  assert.equal(body.error, error);
  assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
  assert.equal(dumped.indexOf("SELECT") < 0, true);
  assert.equal(dumped.indexOf("permission denied") < 0, true);
  assert.equal(dumped.indexOf("GRANT") < 0, true);
}

test("POST /api/admin/users SQL sentinel is generic 500; permission denied is curated 503", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    await assertNoLeak(
      await adminPost(jsonRequest("http://local.test/api/admin/users", "POST", { username: "pat", password: "secret" })),
      500,
      INTERNAL_ERROR_MESSAGE
    );
    throwBox.err = new Error(PERMISSION);
    await assertNoLeak(
      await adminPost(jsonRequest("http://local.test/api/admin/users", "POST", { username: "pat", password: "secret" })),
      503,
      PUBLIC_SETUP_MESSAGE
    );
    throwBox.err = new Error("Username is required");
    const allow = await adminPost(
      jsonRequest("http://local.test/api/admin/users", "POST", { username: "pat", password: "secret" })
    );
    assert.equal(allow.status, 400);
    assert.equal((await allow.json()).error, "Username is required");
  } finally {
    console.error = original;
  }
});

test("PATCH /api/admin/users SQL sentinel is generic 500; permission denied is curated 503", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    await assertNoLeak(
      await adminPatch(jsonRequest("http://local.test/api/admin/users", "PATCH", { userId: TARGET, active: true })),
      500,
      INTERNAL_ERROR_MESSAGE
    );
    throwBox.err = new Error(PERMISSION);
    await assertNoLeak(
      await adminPatch(jsonRequest("http://local.test/api/admin/users", "PATCH", { userId: TARGET, active: true })),
      503,
      PUBLIC_SETUP_MESSAGE
    );
  } finally {
    console.error = original;
  }
});

test("PATCH /api/admin/users/:id SQL sentinel is generic 500; permission denied is curated 503", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    await assertNoLeak(
      await adminIdPatch(jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", { active: true }), {
        params: { id: TARGET },
      }),
      500,
      INTERNAL_ERROR_MESSAGE
    );
    throwBox.err = new Error(PERMISSION);
    await assertNoLeak(
      await adminIdPatch(jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", { active: true }), {
        params: { id: TARGET },
      }),
      503,
      PUBLIC_SETUP_MESSAGE
    );
  } finally {
    console.error = original;
  }
});

test("POST /api/master-settings/users SQL sentinel is generic 500; permission denied is curated 503", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    await assertNoLeak(
      await masterPost(
        jsonRequest("http://local.test/api/master-settings/users", "POST", {
          username: "pat",
          password: "secret",
          tenantIds: [TARGET],
        })
      ),
      500,
      INTERNAL_ERROR_MESSAGE
    );
    throwBox.err = new Error(PERMISSION);
    await assertNoLeak(
      await masterPost(
        jsonRequest("http://local.test/api/master-settings/users", "POST", {
          username: "pat",
          password: "secret",
          tenantIds: [TARGET],
        })
      ),
      503,
      PUBLIC_SETUP_MESSAGE
    );
  } finally {
    console.error = original;
  }
});

function asListedUser() {
  return {
    id: TARGET,
    username: "pat",
    active: true,
    is_master: false,
    email: null,
  };
}

function asTenant() {
  return {
    id: TENANT,
    name: "YB",
    slug: "yb",
    company_tag: "yb",
    active: true,
  };
}

function salesmanSql() {
  return function (strings: TemplateStringsArray) {
    const query = String.raw({ raw: strings });
    if (query.indexOf("nte_invoice_h") >= 0 || query.indexOf("nte_so_h") >= 0) {
      return [{ slsman: "CT", name: "Chris" }];
    }
    return [];
  } as never;
}

test("user-write validators return 400 with their curated text on admin and master-settings routes", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    const tabs = await adminPost(
      jsonRequest("http://local.test/api/admin/users", "POST", {
        username: "pat",
        password: "secret",
        allowedTabs: "not-an-array",
      })
    );
    await assertNoLeak(tabs, 400, "allowedTabs must be an array");

    const masterTabs = await masterPost(
      jsonRequest("http://local.test/api/master-settings/users", "POST", {
        username: "pat",
        password: "secret",
        tenantIds: [TENANT],
        allowedTabs: "not-an-array",
      })
    );
    await assertNoLeak(masterTabs, 400, "allowedTabs must be an array");

    const messages = Array.from(ADMIN_USER_CLIENT_400);
    for (let i = 0; i < messages.length; i++) {
      throwBox.err = clientError(400, messages[i]);
      await assertNoLeak(
        await adminPost(
          jsonRequest("http://local.test/api/admin/users", "POST", { username: "pat", password: "secret" })
        ),
        400,
        messages[i]
      );
      await assertNoLeak(
        await masterPost(
          jsonRequest("http://local.test/api/master-settings/users", "POST", {
            username: "pat",
            password: "secret",
            tenantIds: [TENANT],
          })
        ),
        400,
        messages[i]
      );
    }

    const missing = Array.from(ADMIN_USER_CLIENT_404);
    for (let i = 0; i < missing.length; i++) {
      throwBox.err = clientError(404, missing[i]);
      userBox.findUserById = boom;
      await assertNoLeak(
        await adminIdPatch(jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", { active: true }), {
          params: { id: TARGET },
        }),
        404,
        missing[i]
      );
      await assertNoLeak(
        await masterPatch(
          jsonRequest("http://local.test/api/master-settings/users", "PATCH", { userId: TARGET, active: true })
        ),
        404,
        missing[i]
      );
    }
  } finally {
    console.error = original;
  }
});

test("PATCH /api/admin/users/:id salesman codes return 400 with curated text, not 500", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    userBox.findUserById = async function () {
      return asListedUser();
    };
    userBox.findActiveTenantById = async function () {
      return asTenant();
    };
    setUserSalesmanScopeSqlForTests(salesmanSql());

    const unknown = await adminIdPatch(
      jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", {
        memberships: [{ tenantId: TENANT, userType: "salesman", slsmanCodes: ["ZZZ"] }],
      }),
      { params: { id: TARGET } }
    );
    await assertNoLeak(unknown, 400, salesmanUnknownCodeMessage("ZZZ"));

    const empty = await adminIdPatch(
      jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", {
        memberships: [{ tenantId: TENANT, userType: "salesman", slsmanCodes: [] }],
      }),
      { params: { id: TARGET } }
    );
    await assertNoLeak(empty, 400, SALESMAN_NEED_CODES);

    const omitted = await adminIdPatch(
      jsonRequest("http://local.test/api/admin/users/" + TARGET, "PATCH", {
        memberships: [{ tenantId: TENANT, userType: "salesman" }],
      }),
      { params: { id: TARGET } }
    );
    await assertNoLeak(omitted, 400, SALESMAN_NEED_CODES);
  } finally {
    console.error = original;
  }
});

test("User Master PATCH of the actor's own user is 403 and does not write", async function () {
  asMaster();
  userBox.findUserById = async function () {
    return { id: "master-1", username: "master", active: true, is_master: true, email: null };
  };
  const res = await adminIdPatch(jsonRequest("http://local.test/api/admin/users/master-1", "PATCH", {
    viewCostMargin: true,
    tenantId: TENANT,
  }), { params: { id: "master-1" } });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: SELF_USER_WRITE_ERROR });
});

test("PATCH /api/master-settings/users SQL sentinel is generic 500; permission denied is curated 503", async function () {
  asMaster();
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    await assertNoLeak(
      await masterPatch(
        jsonRequest("http://local.test/api/master-settings/users", "PATCH", { userId: TARGET, active: true })
      ),
      500,
      INTERNAL_ERROR_MESSAGE
    );
    throwBox.err = new Error(PERMISSION);
    await assertNoLeak(
      await masterPatch(
        jsonRequest("http://local.test/api/master-settings/users", "PATCH", { userId: TARGET, active: true })
      ),
      503,
      PUBLIC_SETUP_MESSAGE
    );
  } finally {
    console.error = original;
  }
});
