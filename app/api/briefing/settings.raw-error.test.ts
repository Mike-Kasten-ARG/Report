import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setSessionAuthForTests } from "../../lib/auth/sessionTenant";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const BRIEFING_SETUP_PUBLIC =
  "Morning Brief settings aren't available yet. An administrator needs to finish setup.";
const CUSTOM_BRIEF_SETUP_PUBLIC = "Custom Brief isn't available yet. An administrator needs to finish setup.";
const TENANT = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const throwBox: { err: Error } = { err: new Error("TODO(backend): create public.morning_brief_settings. " + SENTINEL) };

function defaults() {
  return {
    recipients: [],
    daysOfWeek: ["mon"],
    sendTime: "07:00",
    timezone: "America/New_York",
    enabled: false,
    selectedScorecardIds: [],
    customBriefEnabled: false,
    customBriefPromptIds: [],
    customBriefUserId: "",
    lastSentAt: null,
    lastError: null,
    lastSentLocalDate: null,
  };
}

mock.module(new URL("../../lib/briefing/settings.ts", import.meta.url).href, {
  namedExports: {
    BRIEFING_SETUP_PUBLIC: BRIEFING_SETUP_PUBLIC,
    defaultBriefingSettings: defaults,
    isBriefingSetupError: function (e: unknown) {
      const msg = String((e && typeof e === "object" && "message" in e ? (e as { message?: unknown }).message : "") || "");
      return msg.indexOf("TODO(backend)") === 0 || msg.toLowerCase().indexOf("permission denied") >= 0;
    },
    loadBriefingSettings: async function () {
      throw throwBox.err;
    },
    saveBriefingSettings: async function () {
      throw throwBox.err;
    },
  },
});

mock.module(new URL("../../lib/briefing/customBrief.ts", import.meta.url).href, {
  namedExports: {
    CUSTOM_BRIEF_SETUP_PUBLIC: CUSTOM_BRIEF_SETUP_PUBLIC,
    customBriefColumnsReady: async function () {
      return true;
    },
    isMissingColumn: function () {
      return false;
    },
    listCustomBriefPickerPrompts: async function () {
      return [];
    },
    resolveCustomBriefPrompts: async function () {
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
  throwBox.err = new Error("TODO(backend): create public.morning_brief_settings. " + SENTINEL);
});

test("briefing settings GET SQL sentinel stays out of the 200 dbError body", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { GET } = await import("./settings/route.ts");
    const res = await GET();
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 200);
    assert.equal(body.dbError, BRIEFING_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});

test("briefing settings PUT SQL sentinel is 503 curated copy", async function () {
  authAs();
  const original = console.error;
  console.error = function () {};
  try {
    const { PUT } = await import("./settings/route.ts");
    const res = await PUT(
      new Request("http://local.test/api/briefing/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      })
    );
    const body = await res.json();
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 503);
    assert.equal(body.error, BRIEFING_SETUP_PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
  }
});
