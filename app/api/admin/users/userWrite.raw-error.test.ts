import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../../lib/auth/sessionTenant";
import { INTERNAL_ERROR_MESSAGE } from "../../../lib/http/internalError";
import { PUBLIC_SETUP_MESSAGE } from "../../../lib/http/curatedRouteError";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const PERMISSION = "permission denied for table users";
const TARGET = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

function boom() {
  return Promise.reject(throwBox.err);
}

mock.module(new URL("../../../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    createUser: boom,
    createEndUser: boom,
    findUserById: boom,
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
