import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../lib/http/internalError";
import { parseYearMonth } from "../../lib/parseYearMonth";

const AUDIT_SETUP_PUBLIC = "Audit trail isn't available yet. An administrator needs to finish setup.";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("../../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      function sql() {
        return Promise.resolve([]);
      }
      return sql;
    },
    parseYearMonth: parseYearMonth,
  },
});

mock.module(new URL("../../lib/audit/list.ts", import.meta.url).href, {
  namedExports: {
    listAuditEvents: async function () {
      throw throwBox.err;
    },
    auditFilterActions: function () {
      return [];
    },
    isAuditSetupError: function (e: unknown) {
      const msg = String((e && typeof e === "object" && "message" in e ? (e as { message?: unknown }).message : "") || "");
      return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
    },
  },
});

function authAs(isMaster = false) {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER,
        username: "pat",
        isMaster: isMaster,
        forceDemo: false,
        tenantId: TENANT,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        allowedTenantIds: [TENANT],
        allowedTabs: null,
        allowedProducts: ["bi"],
        userType: "tenant_admin",
        slsmanCodes: [],
      },
    };
  });
}

afterEach(function () {
  setSessionAuthForTests(null);
  throwBox.err = new Error(SENTINEL);
});

test("audit GET SQL sentinel is a generic 500, never in the body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./audit/route.ts");
    const res = await GET(new Request("http://local.test/api/settings/audit"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});

test("audit GET setup throw uses curated dbError copy", async function () {
  throwBox.err = new Error('TODO(backend): create public.audit_events. ' + SENTINEL);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./audit/route.ts");
    const res = await GET(new Request("http://local.test/api/settings/audit"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, AUDIT_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});

test("master-settings audit GET setup throw uses curated dbError copy", async function () {
  throwBox.err = new Error("TODO(backend): create public.audit_events. " + SENTINEL);
  authAs(true);
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("../master-settings/audit/route.ts");
    const res = await GET(new Request("http://local.test/api/master-settings/audit"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, AUDIT_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});
