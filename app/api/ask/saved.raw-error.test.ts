import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";
import { setTenantScopeReadersForTests } from "../../lib/tenant-scope";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../../lib/http/internalError";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const REGEX_WORD = "customerId amount required";
const ASK_SAVED_SETUP_PUBLIC = "Saved prompts aren't available yet. An administrator needs to finish setup.";
const ASK_SCHEDULE_SETUP_PUBLIC = "Ask Mike schedules aren't available yet. An administrator needs to finish setup.";
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";
const CPG = { id: TENANT, tag: "cpg", name: "CPG" };

const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("../../lib/askSaved/store.ts", import.meta.url).href, {
  namedExports: {
    ASK_SAVED_LIST_MAX: 100,
    ASK_SAVED_SETUP_PUBLIC: ASK_SAVED_SETUP_PUBLIC,
    ensureAskSavedSchema: async function () {},
    askSavedDbSetupError: function () {
      return "TODO(backend): unused";
    },
    listSavedPrompts: async function () {
      throw throwBox.err;
    },
    getSavedPrompt: async function () {
      throw throwBox.err;
    },
    createSavedPrompt: async function () {
      throw throwBox.err;
    },
    updateSavedPrompt: async function () {
      throw throwBox.err;
    },
    deleteSavedPrompt: async function () {
      throw throwBox.err;
    },
  },
});

mock.module(new URL("../../lib/askSchedules/store.ts", import.meta.url).href, {
  namedExports: {
    ASK_SCHEDULE_SETUP_PUBLIC: ASK_SCHEDULE_SETUP_PUBLIC,
    ASK_SCHEDULE_LIST_MAX: 20,
    ensureAskScheduleSchema: async function () {},
    askScheduleDbSetupError: function () {
      return "TODO(backend): unused";
    },
    listAskSchedules: async function () {
      throw throwBox.err;
    },
    lastOwnerEmail: async function () {
      return "";
    },
    getAskSchedule: async function () {
      throw throwBox.err;
    },
    createAskSchedule: async function () {
      throw throwBox.err;
    },
    updateAskSchedule: async function () {
      throw throwBox.err;
    },
    deleteAskSchedule: async function () {
      throw throwBox.err;
    },
    listEnabledAskScheduleJobs: async function () {
      return [];
    },
    getOwnedAskScheduleJob: async function () {
      return null;
    },
    recordAskScheduleSend: async function () {},
    defaultAskScheduleDraft: function () {
      return {};
    },
  },
});

function authAs() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG];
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
    return {
      user: {
        userId: USER,
        username: "pat",
        isMaster: false,
        forceDemo: false,
        tenantId: TENANT,
        tenantCompanyTag: "cpg",
        tenantName: "CPG",
        tenantSelection: TENANT,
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
  setTenantScopeReadersForTests(null);
  throwBox.err = new Error(SENTINEL);
});

test("ask/saved GET SQL sentinel never appears in the body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./saved/route.ts");
    const res = await GET(new Request("http://local.test/api/ask/saved"));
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

test("ask/saved POST regex-word raw DB error is 500 not 400", async function () {
  throwBox.err = new Error(REGEX_WORD);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { POST } = await import("./saved/route.ts");
    const res = await POST(
      new Request("http://local.test/api/ask/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "YTD sales" }),
      })
    );
    const body = await res.json();
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("required") < 0, true);
  } finally {
    console.error = original;
  }
});

test("ask/saved POST curated prompt 400 still works", async function () {
  throwBox.err = new Error("Prompt text is required");
  authAs();
  const { POST } = await import("./saved/route.ts");
  const res = await POST(
    new Request("http://local.test/api/ask/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "" }),
    })
  );
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "Prompt text is required");
});

test("ask/schedules GET setup throw is 503 curated copy without sentinel", async function () {
  throwBox.err = new Error("TODO(backend): create public.ask_mike_schedules. " + SENTINEL);
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./schedules/route.ts");
    const res = await GET(new Request("http://local.test/api/ask/schedules"));
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 503);
    assert.equal(body.error, ASK_SCHEDULE_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
