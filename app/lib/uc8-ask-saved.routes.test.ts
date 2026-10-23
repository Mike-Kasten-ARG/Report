/**
 * UC8: Saved Ask Mike prompts are a combined-safe per-user surface.
 * All-tenants (bf+cpg) must list without Pick one tenant. Never leak
 * another user's rows or tenants outside the caller's memberships.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, mock, test } from "node:test";
import { PICK_ONE_TENANT } from "./tenantScopeConstants";

const sqlCalls: { text: string; values: unknown[] }[] = [];

type SavedRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  name: string;
  prompt: string;
  mode: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  last_used_at: string;
};

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const REVOKED_ID = "99999999-9999-4999-8999-999999999999";
const USER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const PROMPT_A_CPG = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const PROMPT_A_BF = "aaaaaaaa-2222-4222-8222-aaaaaaaaaaaa";
const PROMPT_B_CPG = "bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb";
const SCHED_A_CPG = "cccccccc-1111-4111-8111-aaaaaaaaaaaa";
const SCHED_A_BF = "cccccccc-2222-4222-8222-aaaaaaaaaaaa";
const SCHED_B_CPG = "cccccccc-1111-4111-8111-bbbbbbbbbbbb";

const NOW = "2026-10-23T12:00:00.000Z";

const SAVED_ROWS: SavedRow[] = [
  {
    id: PROMPT_A_CPG,
    tenant_id: CPG_ID,
    user_id: USER_A,
    name: "A CPG prompt",
    prompt: "CPG sales?",
    mode: "normal",
    pinned: false,
    created_at: NOW,
    updated_at: NOW,
    last_used_at: NOW,
  },
  {
    id: PROMPT_A_BF,
    tenant_id: BF_ID,
    user_id: USER_A,
    name: "A BF prompt",
    prompt: "BF sales?",
    mode: "normal",
    pinned: false,
    created_at: NOW,
    updated_at: NOW,
    last_used_at: NOW,
  },
  {
    id: PROMPT_B_CPG,
    tenant_id: CPG_ID,
    user_id: USER_B,
    name: "B leak prompt",
    prompt: "secret",
    mode: "normal",
    pinned: false,
    created_at: NOW,
    updated_at: NOW,
    last_used_at: NOW,
  },
];

function valuesHas(values: unknown[], needle: string): boolean {
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (value === needle) return true;
    if (Array.isArray(value)) {
      for (let j = 0; j < value.length; j++) {
        if (value[j] === needle) return true;
      }
    }
  }
  return false;
}

const SCHEDULE_ROWS = [
  {
    id: SCHED_A_CPG,
    tenant_id: CPG_ID,
    user_id: USER_A,
    saved_prompt_id: PROMPT_A_CPG,
    prompt_name: "A CPG prompt",
    prompt: "CPG sales?",
    mode: "normal",
    cadence: "weekdays",
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    owner_email: "a@example.com",
    extra_recipients: [],
    last_sent_at: null,
    last_sent_local_date: null,
    last_error: null,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: SCHED_A_BF,
    tenant_id: BF_ID,
    user_id: USER_A,
    saved_prompt_id: PROMPT_A_BF,
    prompt_name: "A BF prompt",
    prompt: "BF sales?",
    mode: "normal",
    cadence: "weekdays",
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    owner_email: "a@example.com",
    extra_recipients: [],
    last_sent_at: null,
    last_sent_local_date: null,
    last_error: null,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: SCHED_B_CPG,
    tenant_id: CPG_ID,
    user_id: USER_B,
    saved_prompt_id: PROMPT_B_CPG,
    prompt_name: "B leak prompt",
    prompt: "secret",
    mode: "normal",
    cadence: "weekdays",
    send_time: "07:00",
    tz_name: "America/New_York",
    enabled: true,
    owner_email: "b@example.com",
    extra_recipients: [],
    last_sent_at: null,
    last_sent_local_date: null,
    last_error: null,
    created_at: NOW,
    updated_at: NOW,
  },
];

function createFixtureSql() {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });
    if (/LIMIT 0/i.test(text)) return Promise.resolve([]);
    if (/COUNT/i.test(text) && /ask_mike_saved_prompts/i.test(text)) {
      return Promise.resolve([{ n: 0 }]);
    }
    if (/INSERT INTO public\.ask_mike_saved_prompts/i.test(text)) {
      return Promise.resolve([
        {
          id: values[0],
          tenant_id: values[1],
          user_id: values[2],
          name: values[3],
          prompt: values[4],
          mode: values[5],
          pinned: values[6],
          created_at: NOW,
          updated_at: NOW,
          last_used_at: NOW,
        },
      ]);
    }
    if (/FROM\s+public\.ask_mike_schedules/i.test(text)) {
      return Promise.resolve(
        SCHEDULE_ROWS.filter(function (row) {
          if (!valuesHas(values, row.user_id)) return false;
          if (!valuesHas(values, row.tenant_id)) return false;
          if (/\bs\.id\s*=/i.test(text) && !valuesHas(values, row.id)) return false;
          return true;
        })
      );
    }
    if (/FROM\s+public\.ask_mike_saved_prompts/i.test(text)) {
      return Promise.resolve(
        SAVED_ROWS.filter(function (row) {
          if (!valuesHas(values, row.user_id)) return false;
          if (!valuesHas(values, row.tenant_id)) return false;
          if (/\bid\s*=/i.test(text) && !valuesHas(values, row.id)) return false;
          return true;
        })
      );
    }
    return Promise.resolve([]);
  }
  return sql;
}

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createFixtureSql();
    },
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://ask-saved-uc8-test";

function combinedUser(userId = USER_A) {
  return {
    userId: userId,
    username: userId === USER_A ? "mt_cpg_bf" : "other",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
  };
}

function singleTenantUser(userId = USER_A) {
  return {
    userId: userId,
    username: "single_cpg",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: CPG_ID,
    allowedTenantIds: [CPG_ID],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
  };
}

function masterUser() {
  return {
    userId: USER_A,
    username: "master",
    isMaster: true,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: CPG_ID,
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null as string[] | null,
    allowedProducts: ["bi"],
    userType: "tenant_admin",
    slsmanCodes: [],
  };
}

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

async function readRes(res: Response) {
  const json = await res.json().catch(function () {
    return {};
  });
  return { status: res.status, body: json };
}

let requireApiSessionTenant: typeof import("./auth/sessionTenant").requireApiSessionTenant;
let setSessionAuthForTests: typeof import("./auth/sessionTenant").setSessionAuthForTests;
let setTenantScopeReadersForTests: typeof import("./tenant-scope").setTenantScopeReadersForTests;
let savedGet: (request: Request) => Promise<Response>;
let savedPost: (request: Request) => Promise<Response>;
let savedItemGet: (request: Request, ctx: { params: { id: string } }) => Promise<Response>;
let schedulesGet: (request: Request) => Promise<Response>;

before(async function () {
  const sessionMod = await import("./auth/sessionTenant");
  const scopeMod = await import("./tenant-scope");
  requireApiSessionTenant = sessionMod.requireApiSessionTenant;
  setSessionAuthForTests = sessionMod.setSessionAuthForTests;
  setTenantScopeReadersForTests = scopeMod.setTenantScopeReadersForTests;
  const savedRoute = await import("../api/ask/saved/route.ts");
  savedGet = savedRoute.GET;
  savedPost = savedRoute.POST;
  savedItemGet = (await import("../api/ask/saved/[id]/route.ts")).GET;
  schedulesGet = (await import("../api/ask/schedules/route.ts")).GET;
});

function installReaders() {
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
    productAccess: async function () {
      return ["bi"];
    },
  });
}

function authAs(user: ReturnType<typeof combinedUser>) {
  setSessionAuthForTests(async function () {
    return { user: user };
  });
}

afterEach(function () {
  sqlCalls.length = 0;
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
});

after(function () {
  if (setSessionAuthForTests) setSessionAuthForTests(null);
  if (setTenantScopeReadersForTests) setTenantScopeReadersForTests(null);
});

test("saved routes pass the request to requireApiSessionTenant", function () {
  const session = readFileSync("app/lib/askSaved/session.ts", "utf8");
  const listApi = readFileSync("app/api/ask/saved/route.ts", "utf8");
  const itemApi = readFileSync("app/api/ask/saved/[id]/route.ts", "utf8");
  const scheduleApi = readFileSync("app/api/ask/schedules/route.ts", "utf8");
  const ui = readFileSync("app/components/AskMikeSaved.tsx", "utf8");
  const scheduleUi = readFileSync("app/components/AskMikeSchedules.tsx", "utf8");
  const gate = readFileSync("app/lib/auth/sessionTenant.ts", "utf8");
  const scope = readFileSync("app/lib/tenant-scope.ts", "utf8");
  assert.match(session, /requireApiSessionTenant\(request\)/);
  assert.match(listApi, /GET\(request: Request\)/);
  assert.match(listApi, /requireAskSavedSession\(request\)/);
  assert.match(itemApi, /requireAskSavedSession\(request\)/);
  assert.match(itemApi, /DELETE\(request: Request/);
  assert.match(itemApi, /deleteSavedPrompt/);
  assert.doesNotMatch(itemApi, /const existing = await getSavedPrompt/);
  assert.match(ui, /askSavedCollectionUrl\(tenantId\)/);
  assert.match(ui, /useSelectedTenantId/);
  assert.match(scheduleApi, /requireAskSavedSession\(request\)/);
  assert.match(scheduleUi, /askScheduleCollectionUrl\(tenantId\)/);
  assert.match(gate, /isCombinedSafeLegacyPath\(request\)/);
  assert.match(scope, /\/api\/ask\/saved/);
  assert.match(scope, /\/api\/ask\/schedules/);
});

test("requireApiSessionTenant needs the request to allow All-tenants on /api/ask/saved", async function () {
  installReaders();
  authAs(combinedUser());
  const blocked = await requireApiSessionTenant();
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.response.status, 400);
    assert.equal((await blocked.response.json()).error, PICK_ONE_TENANT);
  }

  const kpis = await requireApiSessionTenant(req("/api/kpis"));
  assert.equal(kpis.ok, false);
  if (!kpis.ok) {
    assert.equal(kpis.response.status, 400);
    assert.equal((await kpis.response.json()).error, PICK_ONE_TENANT);
  }

  const saved = await requireApiSessionTenant(req("/api/ask/saved"));
  assert.equal(saved.ok, true, "combined /api/ask/saved must not Pick one tenant");
  if (saved.ok) {
    assert.equal(saved.tenant.userId, USER_A);
    assert.equal(saved.tenant.tenantId, CPG_ID);
  }

  const narrowed = await requireApiSessionTenant(req("/api/ask/saved", "tenant=cpg"));
  assert.equal(narrowed.ok, true);
  if (narrowed.ok) {
    assert.equal(narrowed.tenant.tenantCompanyTag, "cpg");
    assert.equal(narrowed.tenant.tenantId, CPG_ID);
  }
});

test("All-tenants multi-tenant user can list their saved reports, not Pick one tenant", async function () {
  installReaders();
  authAs(combinedUser());
  const res = await readRes(await savedGet(req("/api/ask/saved")));
  assert.equal(res.status, 200, String(res.body.error || ""));
  assert.notEqual(res.body.error, PICK_ONE_TENANT);
  const prompts = Array.isArray(res.body.prompts) ? res.body.prompts : [];
  const ids = prompts.map(function (row: { id: string }) {
    return row.id;
  });
  assert.ok(ids.indexOf(PROMPT_A_CPG) >= 0, "own CPG prompt");
  assert.ok(ids.indexOf(PROMPT_A_BF) >= 0, "own BF prompt");
  assert.equal(ids.indexOf(PROMPT_B_CPG), -1, "no cross-user leak");
  assert.equal(prompts.length, 2);
  const listCall = sqlCalls.filter(function (call) {
    return /SELECT id, tenant_id/.test(call.text);
  })[0];
  assert.ok(listCall, "list query ran");
  assert.ok(valuesHas(listCall.values, USER_A), "list is scoped to the signed-in user");
  assert.ok(valuesHas(listCall.values, CPG_ID) && valuesHas(listCall.values, BF_ID), "list uses membership tenants");
});

test("All-tenants user with ?tenant=cpg lists only that tenant", async function () {
  installReaders();
  authAs(combinedUser());
  const res = await readRes(await savedGet(req("/api/ask/saved", "tenant=cpg")));
  assert.equal(res.status, 200, String(res.body.error || ""));
  const ids = (Array.isArray(res.body.prompts) ? res.body.prompts : []).map(function (row: { id: string }) {
    return row.id;
  });
  assert.deepEqual(ids, [PROMPT_A_CPG]);
  assert.equal(ids.indexOf(PROMPT_A_BF), -1);
});

test("single-tenant user saved list is unchanged", async function () {
  installReaders();
  authAs(singleTenantUser());
  const res = await readRes(await savedGet(req("/api/ask/saved")));
  assert.equal(res.status, 200, String(res.body.error || ""));
  const prompts = Array.isArray(res.body.prompts) ? res.body.prompts : [];
  const ids = prompts.map(function (row: { id: string }) {
    return row.id;
  });
  assert.deepEqual(ids, [PROMPT_A_CPG]);
  const listCall = sqlCalls.filter(function (call) {
    return /SELECT id, tenant_id/.test(call.text);
  })[0];
  assert.ok(listCall);
  assert.ok(valuesHas(listCall.values, USER_A));
  assert.ok(valuesHas(listCall.values, CPG_ID));
  assert.equal(valuesHas(listCall.values, BF_ID), false, "single-tenant list stays on CPG");
});

test("combined list never returns another user's saved prompt, even by id", async function () {
  installReaders();
  authAs(combinedUser(USER_A));
  const list = await readRes(await savedGet(req("/api/ask/saved")));
  assert.equal(list.status, 200);
  const names = (Array.isArray(list.body.prompts) ? list.body.prompts : []).map(function (row: { name: string }) {
    return row.name;
  });
  assert.equal(names.indexOf("B leak prompt"), -1);

  const stolen = await readRes(await savedItemGet(req("/api/ask/saved/" + PROMPT_B_CPG), { params: { id: PROMPT_B_CPG } }));
  assert.equal(stolen.status, 404);
  assert.equal(stolen.body.error, "Saved prompt not found");

  authAs(combinedUser(USER_B));
  const other = await readRes(await savedGet(req("/api/ask/saved")));
  assert.equal(other.status, 200);
  const otherIds = (Array.isArray(other.body.prompts) ? other.body.prompts : []).map(function (row: { id: string }) {
    return row.id;
  });
  assert.deepEqual(otherIds, [PROMPT_B_CPG]);
  assert.equal(otherIds.indexOf(PROMPT_A_CPG), -1);
  assert.equal(otherIds.indexOf(PROMPT_A_BF), -1);
});

test("Master with a selected tenant still lists that tenant's saved prompts", async function () {
  installReaders();
  authAs(masterUser());
  const res = await readRes(await savedGet(req("/api/ask/saved")));
  assert.equal(res.status, 200, String(res.body.error || ""));
  const ids = (Array.isArray(res.body.prompts) ? res.body.prompts : []).map(function (row: { id: string }) {
    return row.id;
  });
  assert.deepEqual(ids, [PROMPT_A_CPG]);
});

test("ask saved URLs stamp ?tenant= only when a tenant is set", async function () {
  const urls = await import("./askSaved/urls");
  assert.equal(urls.askSavedCollectionUrl(""), "/api/ask/saved");
  assert.equal(urls.askSavedCollectionUrl(null), "/api/ask/saved");
  assert.equal(urls.askSavedCollectionUrl("cpg"), "/api/ask/saved?tenant=cpg");
  assert.equal(urls.askSavedItemUrl(PROMPT_A_CPG, "bf"), "/api/ask/saved/" + PROMPT_A_CPG + "?tenant=bf");
  assert.equal(urls.askSavedItemUrl(PROMPT_A_CPG, ""), "/api/ask/saved/" + PROMPT_A_CPG);
  assert.equal(urls.askScheduleCollectionUrl("cpg"), "/api/ask/schedules?tenant=cpg");
  assert.equal(urls.askScheduleSendTestUrl(SCHED_A_CPG, "bf"), "/api/ask/schedules/" + SCHED_A_CPG + "/send-test?tenant=bf");
});

test("combined POST write tenant uses the home tenant only if it is still a membership", async function () {
  const { askSavedWriteTenantId } = await import("./askSaved/session");
  const { buildTenantScope } = await import("./tenant-scope");
  const combined = buildTenantScope({
    tenants: [
      { id: BF_ID, tag: "bf", name: "BF" },
      { id: CPG_ID, tag: "cpg", name: "CPG" },
    ],
    mode: "combined",
  });
  assert.equal(askSavedWriteTenantId(combined, CPG_ID), CPG_ID);
  assert.equal(askSavedWriteTenantId(combined, REVOKED_ID), BF_ID, "revoked home falls back to first live membership");
  const single = buildTenantScope({
    tenants: [{ id: CPG_ID, tag: "cpg", name: "CPG" }],
    mode: "single",
  });
  assert.equal(askSavedWriteTenantId(single, REVOKED_ID), CPG_ID);
});

test("All-tenants POST with a revoked login tenant stores on the first current membership", async function () {
  installReaders();
  authAs({
    ...combinedUser(),
    tenantId: REVOKED_ID,
    tenantCompanyTag: "old",
    tenantName: "Old",
    allowedTenantIds: [REVOKED_ID, CPG_ID, BF_ID],
  });
  const res = await readRes(
    await savedPost(
      new Request("http://local.test/api/ask/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "keep this save" }),
      })
    )
  );
  assert.equal(res.status, 200, String(res.body.error || ""));
  const insert = sqlCalls.filter(function (call) {
    return /INSERT INTO public\.ask_mike_saved_prompts/i.test(call.text);
  })[0];
  assert.ok(insert, "create insert ran");
  assert.ok(valuesHas(insert.values, BF_ID), "write tenant is the first live membership");
  assert.equal(valuesHas(insert.values, REVOKED_ID), false, "revoked login tenant is not used");
  assert.ok(valuesHas(insert.values, USER_A));
});

test("All-tenants user can list Ask Mike schedules, not Pick one tenant", async function () {
  installReaders();
  authAs(combinedUser());
  const blocked = await requireApiSessionTenant();
  assert.equal(blocked.ok, false);
  const gated = await requireApiSessionTenant(req("/api/ask/schedules"));
  assert.equal(gated.ok, true, "combined /api/ask/schedules must not Pick one tenant");
  const res = await readRes(await schedulesGet(req("/api/ask/schedules")));
  assert.equal(res.status, 200, String(res.body.error || ""));
  assert.notEqual(res.body.error, PICK_ONE_TENANT);
  const ids = (Array.isArray(res.body.schedules) ? res.body.schedules : []).map(function (row: { id: string }) {
    return row.id;
  });
  assert.ok(ids.indexOf(SCHED_A_CPG) >= 0);
  assert.ok(ids.indexOf(SCHED_A_BF) >= 0);
  assert.equal(ids.indexOf(SCHED_B_CPG), -1, "no cross-user schedule leak");
});
