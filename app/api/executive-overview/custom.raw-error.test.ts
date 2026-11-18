import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { NextResponse } from "next/server";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const CUSTOM_BRIEF_SETUP_PUBLIC = "Custom Brief isn't available yet. An administrator needs to finish setup.";
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const throwBox: { err: Error } = {
  err: new Error("TODO(backend): add Custom Brief columns. " + SENTINEL),
};

mock.module(new URL("../../lib/demo/session.ts", import.meta.url).href, {
  namedExports: {
    demoJson: async function (data: unknown, init?: ResponseInit) {
      return NextResponse.json(data, init);
    },
  },
});

mock.module(new URL("../../lib/briefing/customBrief.ts", import.meta.url).href, {
  namedExports: {
    CUSTOM_BRIEF_SETUP_PUBLIC: CUSTOM_BRIEF_SETUP_PUBLIC,
    customBriefAsOf: function () {
      return "2026-11-18";
    },
    customBriefColumnsReady: async function () {
      throw throwBox.err;
    },
    customBriefEmptyReason: function () {
      return null;
    },
    isMissingColumn: function () {
      return true;
    },
    resolveCustomBriefPrompts: async function () {
      return [];
    },
    runCustomBriefSections: async function () {
      return [];
    },
  },
});

function authAs() {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: USER,
        username: "pat",
        isMaster: false,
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
  throwBox.err = new Error("TODO(backend): add Custom Brief columns. " + SENTINEL);
});

test("executive-overview/custom SQL sentinel stays out of the 200 dbError body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./custom/route.ts");
    const res = await GET(new Request("http://local.test/api/executive-overview/custom"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, CUSTOM_BRIEF_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
