import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const CPG_ID = "22222222-2222-2222-2222-222222222222";
const SS_ID = "33333333-3333-3333-3333-333333333333";
const NEW_ID = "44444444-4444-4444-4444-444444444444";
const DEAD_ID = "55555555-5555-5555-5555-555555555555";

type MembershipRow = { user_id: string; tenant_id: string; role: string };
type TabGrantRow = { user_id: string; tenant_id: string; allowed_tabs: string[] };
type ScopeRow = { user_id: string; tenant_id: string; user_type: string; slsman_codes: string[] };

const tenants: Record<string, Record<string, unknown>> = {
  [CPG_ID]: { id: CPG_ID, name: "CPG Co", company_tag: "cpg", slug: "cpg", active: true },
  [SS_ID]: { id: SS_ID, name: "Supply Solutions", company_tag: "ss", slug: "ss", active: false },
  [NEW_ID]: { id: NEW_ID, name: "New Tenant", company_tag: "new", slug: "new", active: true },
  [DEAD_ID]: { id: DEAD_ID, name: "Dead Tenant", company_tag: "dead", slug: "dead", active: false },
};

const sqlCalls: { text: string; values: unknown[] }[] = [];
let memberships: MembershipRow[] = [];
let tabGrants: TabGrantRow[] = [];
let salesmanScopes: ScopeRow[] = [];
let otherUserEmails: string[] = [];
let currentUserEmail: string | null = null;
const txnTexts: string[] = [];

function resetStore() {
  sqlCalls.length = 0;
  otherUserEmails = [];
  currentUserEmail = null;
  txnTexts.length = 0;
  tenants[CPG_ID] = { id: CPG_ID, name: "CPG Co", company_tag: "cpg", slug: "cpg", active: true, deleted_at: null };
  tenants[SS_ID] = { id: SS_ID, name: "Supply Solutions", company_tag: "ss", slug: "ss", active: false, deleted_at: null };
  tenants[NEW_ID] = { id: NEW_ID, name: "New Tenant", company_tag: "new", slug: "new", active: true, deleted_at: null };
  tenants[DEAD_ID] = { id: DEAD_ID, name: "Dead Tenant", company_tag: "dead", slug: "dead", active: false, deleted_at: null };
  Object.keys(tenants).forEach(function (id) {
    if (id !== CPG_ID && id !== SS_ID && id !== NEW_ID && id !== DEAD_ID) delete tenants[id];
  });
  memberships = [
    { user_id: USER_ID, tenant_id: CPG_ID, role: "admin" },
    { user_id: USER_ID, tenant_id: SS_ID, role: "readonly" },
  ];
  tabGrants = [
    { user_id: USER_ID, tenant_id: CPG_ID, allowed_tabs: ["home"] },
    { user_id: USER_ID, tenant_id: SS_ID, allowed_tabs: ["invoices"] },
  ];
  salesmanScopes = [
    { user_id: USER_ID, tenant_id: SS_ID, user_type: "salesman", slsman_codes: ["18"] },
  ];
}

function tenantJoinRow(m: MembershipRow) {
  const tenant = tenants[m.tenant_id];
  if (!tenant) return null;
  return {
    id: tenant.id,
    name: tenant.name,
    company_tag: tenant.company_tag,
    active: tenant.active,
    role: m.role,
  };
}

function storedEmail(value: unknown) {
  const text = String(value == null ? "" : value).trim().toLowerCase();
  return text || null;
}

function executeAdminTxn(text: string, values: unknown[]) {
  if (/pg_advisory_xact_lock/i.test(text)) return [];
  if (text.indexOf("user_email_admin_commit") >= 0) {
    // Compare the bound value as-is. Re-folding here would hide a production
    // drop of toLowerCase()/trim() before the SQL bind (issue #588 f/e).
    const bound = values[1] == null ? null : String(values[1]);
    const before = storedEmail(currentUserEmail);
    const changed = before !== bound;
    const taken = changed && !!bound && otherUserEmails.indexOf(bound) >= 0;
    if (taken) return [{ locked_n: 1, collision_int: 1, updated_id: null }];
    return [{ locked_n: 1, collision_int: 0, updated_id: USER_ID }];
  }
  return [];
}

function createSql() {
  const sql: any = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });

    if (/pg_advisory_xact_lock/i.test(text) || text.indexOf("user_email_admin_commit") >= 0) {
      return Object.assign(Promise.resolve([]), { text: text, values: values });
    }

    if (/FROM\s+public\.users/i.test(text) && /LOWER\s*\(\s*BTRIM\s*\(\s*email/i.test(text) && /id <>/i.test(text)) {
      const wanted = String(values[1] == null ? "" : values[1]).trim().toLowerCase();
      const hit = otherUserEmails.some(function (email) {
        return email.trim().toLowerCase() === wanted;
      });
      return Promise.resolve(hit ? [{ "?column?": 1 }] : []);
    }

    if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
      return Promise.resolve([
        {
          id: USER_ID,
          username: "cpg",
          password_hash: "x",
          is_master: false,
          force_demo: false,
          active: true,
          email: currentUserEmail,
        },
      ]);
    }

    if (/FROM\s+public\.memberships m/i.test(text) && /INNER JOIN\s+public\.tenants/i.test(text)) {
      const uid = String(values[0] || "");
      const rows = memberships
        .filter(function (m) {
          return m.user_id === uid;
        })
        .map(tenantJoinRow)
        .filter(function (row) {
          if (!row || row.active !== true) return false;
          const tenant = tenants[String(row.id)];
          return !tenant || !tenant.deleted_at;
        });
      return Promise.resolve(rows);
    }

    if (/FROM\s+public\.memberships m/i.test(text) && /LEFT JOIN\s+public\.tenants/i.test(text) && /t\.active IS NOT TRUE/i.test(text)) {
      const uid = String(values[0] || "");
      const rows = memberships
        .filter(function (m) {
          return m.user_id === uid;
        })
        .filter(function (m) {
          const tenant = tenants[m.tenant_id];
          if (tenant && tenant.deleted_at) return false;
          return !tenant || tenant.active !== true;
        })
        .map(function (m) {
          return { tenant_id: m.tenant_id };
        });
      return Promise.resolve(rows);
    }

    if (/FROM\s+public\.tenants/i.test(text) && /id =/i.test(text) && /active IS TRUE/i.test(text)) {
      const id = String(values[0] || "");
      const tenant = tenants[id];
      if (tenant && tenant.active === true && !tenant.deleted_at) return Promise.resolve([tenant]);
      return Promise.resolve([]);
    }

    if (/FROM\s+public\.tenants/i.test(text) && /active IS TRUE/i.test(text) && /deleted_at IS NULL/i.test(text)) {
      const rows = Object.keys(tenants)
        .map(function (id) {
          return tenants[id];
        })
        .filter(function (tenant) {
          return tenant.active === true && !tenant.deleted_at;
        })
        .sort(function (a, b) {
          return String(a.name).localeCompare(String(b.name));
        });
      return Promise.resolve(rows);
    }

    if (/DELETE FROM public\.memberships/i.test(text)) {
      const uid = String(values[0] || "");
      const kept = Array.isArray(values[1]) ? (values[1] as string[]) : [];
      memberships = memberships.filter(function (m) {
        if (m.user_id !== uid) return true;
        return kept.indexOf(m.tenant_id) >= 0;
      });
      return Promise.resolve([]);
    }

    if (/INSERT INTO public\.memberships/i.test(text)) {
      memberships.push({
        user_id: String(values[0] || ""),
        tenant_id: String(values[1] || ""),
        role: String(values[2] || ""),
      });
      return Promise.resolve([]);
    }

    if (/FROM\s+public\.membership_tab_permissions/i.test(text) && /LIMIT 0/i.test(text)) {
      return Promise.resolve([]);
    }

    if (/SELECT tenant_id, allowed_tabs/i.test(text)) {
      const uid = String(values[0] || "");
      return Promise.resolve(
        tabGrants
          .filter(function (row) {
            return row.user_id === uid;
          })
          .map(function (row) {
            return { tenant_id: row.tenant_id, allowed_tabs: row.allowed_tabs };
          })
      );
    }

    if (/DELETE FROM public\.membership_tab_permissions/i.test(text)) {
      const uid = String(values[0] || "");
      tabGrants = tabGrants.filter(function (row) {
        if (row.user_id !== uid) return true;
        for (let i = 0; i < memberships.length; i++) {
          if (memberships[i].user_id === row.user_id && memberships[i].tenant_id === row.tenant_id) {
            return true;
          }
        }
        return false;
      });
      return Promise.resolve([]);
    }

    if (/FROM\s+public\.user_salesman_scope/i.test(text) && /LIMIT 0/i.test(text)) {
      return Promise.resolve([]);
    }

    if (/CREATE TABLE IF NOT EXISTS public\.user_salesman_scope/i.test(text)) {
      return Promise.resolve([]);
    }

    if (/FROM\s+public\.user_salesman_scope/i.test(text) && /SELECT/i.test(text)) {
      const uid = String(values[0] || "");
      const tid = values.length > 1 ? String(values[1] || "") : "";
      return Promise.resolve(
        salesmanScopes.filter(function (row) {
          if (row.user_id !== uid) return false;
          if (tid && row.tenant_id !== tid) return false;
          return true;
        })
      );
    }

    if (/INSERT INTO public\.user_salesman_scope/i.test(text)) {
      const uid = String(values[0] || "");
      const tid = String(values[1] || "");
      const userType = String(values[2] || "");
      const codes = Array.isArray(values[3]) ? (values[3] as string[]) : [];
      let replaced = false;
      salesmanScopes = salesmanScopes.map(function (row) {
        if (row.user_id === uid && row.tenant_id === tid) {
          replaced = true;
          return { user_id: uid, tenant_id: tid, user_type: userType, slsman_codes: codes };
        }
        return row;
      });
      if (!replaced) {
        salesmanScopes.push({ user_id: uid, tenant_id: tid, user_type: userType, slsman_codes: codes });
      }
      return Promise.resolve([]);
    }

    if (/DELETE FROM public\.user_salesman_scope/i.test(text)) {
      const uid = String(values[0] || "");
      const keep = Array.isArray(values[1]) ? (values[1] as string[]) : [];
      if (!keep.length && !/ANY\(/i.test(text)) {
        salesmanScopes = salesmanScopes.filter(function (row) {
          return row.user_id !== uid;
        });
        return Promise.resolve([]);
      }
      salesmanScopes = salesmanScopes.filter(function (row) {
        if (row.user_id !== uid) return true;
        return keep.indexOf(row.tenant_id) >= 0;
      });
      return Promise.resolve([]);
    }

    if (/FROM\s+public\.nte_invoice_h/i.test(text) || /FROM\s+public\.nte_so_h/i.test(text)) {
      return Promise.resolve([{ slsman: "18", name: "Rep 18" }]);
    }

    return Promise.resolve([]);
  };
  sql.transaction = async function (queries: { text?: string; values?: unknown[] }[]) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) {
      const text = String(queries[i] && queries[i].text ? queries[i].text : "");
      const values = queries[i] && queries[i].values ? queries[i].values : [];
      txnTexts.push(text);
      out.push(executeAdminTxn(text, values || []));
    }
    return out;
  };
  return sql;
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createSql();
    },
  },
});

let mapTenant: typeof import("./users").mapTenant;
let replaceMembershipsDetailed: typeof import("./users").replaceMembershipsDetailed;
let listInactiveMembershipTenantIds: typeof import("./users").listInactiveMembershipTenantIds;
let listMembershipTenants: typeof import("./users").listMembershipTenants;
let listActiveTenants: typeof import("./users").listActiveTenants;
let pickableTenantsForUser: typeof import("./users").pickableTenantsForUser;
let resolveAdminUserEmailWrite: typeof import("./users").resolveAdminUserEmailWrite;
let setUserEmail: typeof import("./users").setUserEmail;
let saveMembershipSalesmanScopes: typeof import("../admin/userMasterLoad").saveMembershipSalesmanScopes;
let validateMembershipSalesmanScopes: typeof import("../admin/userMasterLoad").validateMembershipSalesmanScopes;
let resetUserSalesmanScopeEnsureForTests: typeof import("./userSalesmanScope").resetUserSalesmanScopeEnsureForTests;

before(async function () {
  ({
    mapTenant,
    replaceMembershipsDetailed,
    listInactiveMembershipTenantIds,
    listMembershipTenants,
    listActiveTenants,
    pickableTenantsForUser,
    resolveAdminUserEmailWrite,
    setUserEmail,
  } = await import("./users"));
  ({ saveMembershipSalesmanScopes, validateMembershipSalesmanScopes } = await import("../admin/userMasterLoad"));
  ({ resetUserSalesmanScopeEnsureForTests } = await import("./userSalesmanScope"));
});

test("mapTenant returns null for missing rows and maps a valid tenant", function () {
  assert.equal(mapTenant(undefined), null);
  assert.equal(mapTenant(null), null);
  assert.deepEqual(mapTenant({
    id: CPG_ID,
    name: "CPG Co",
    slug: "cpg",
    company_tag: "cpg",
    active: true,
  }), {
    id: CPG_ID,
    name: "CPG Co",
    slug: "cpg",
    company_tag: "cpg",
    active: true,
  });
});

test("replaceMembershipsDetailed keeps an inactive membership and inserts a new active tenant", async function () {
  resetStore();
  const out = await replaceMembershipsDetailed(USER_ID, [
    { tenantId: CPG_ID, role: "admin" },
    { tenantId: SS_ID, role: "readonly" },
    { tenantId: NEW_ID, role: "finance" },
  ]);

  const ssMembership = memberships.filter(function (m) {
    return m.user_id === USER_ID && m.tenant_id === SS_ID;
  });
  assert.equal(ssMembership.length, 1);
  assert.equal(ssMembership[0].role, "readonly");

  const cpgMembership = memberships.filter(function (m) {
    return m.user_id === USER_ID && m.tenant_id === CPG_ID;
  });
  assert.equal(cpgMembership.length, 1);
  assert.equal(cpgMembership[0].role, "admin");

  const newMembership = memberships.filter(function (m) {
    return m.user_id === USER_ID && m.tenant_id === NEW_ID;
  });
  assert.equal(newMembership.length, 1);
  assert.equal(newMembership[0].role, "finance");

  const ssGrants = tabGrants.filter(function (row) {
    return row.user_id === USER_ID && row.tenant_id === SS_ID;
  });
  assert.equal(ssGrants.length, 1);
  assert.deepEqual(ssGrants[0].allowed_tabs, ["invoices"]);

  const deletedMemberships = sqlCalls.filter(function (call) {
    return /DELETE FROM public\.memberships/i.test(call.text);
  });
  assert.equal(deletedMemberships.length, 1);
  assert.deepEqual(deletedMemberships[0].values[1], [SS_ID]);

  const inserts = sqlCalls.filter(function (call) {
    return /INSERT INTO public\.memberships/i.test(call.text);
  });
  const insertedTenantIds = inserts.map(function (call) {
    return String(call.values[1] || "");
  });
  assert.deepEqual(insertedTenantIds, [CPG_ID, NEW_ID]);
  assert.equal(insertedTenantIds.indexOf(SS_ID), -1);

  const returnedIds = out.map(function (row) {
    return row.tenantId;
  });
  assert.deepEqual(returnedIds, [CPG_ID, NEW_ID]);
});

test("replaceMembershipsDetailed rejects a new inactive tenant", async function () {
  resetStore();
  const beforeMemberships = memberships.slice();
  const beforeGrants = tabGrants.map(function (row) {
    return { user_id: row.user_id, tenant_id: row.tenant_id, allowed_tabs: row.allowed_tabs.slice() };
  });

  await assert.rejects(
    function () {
      return replaceMembershipsDetailed(USER_ID, [
        { tenantId: CPG_ID, role: "admin" },
        { tenantId: DEAD_ID, role: "admin" },
      ]);
    },
    { message: "Tenant not found or inactive" }
  );

  assert.deepEqual(memberships, beforeMemberships);
  assert.deepEqual(tabGrants, beforeGrants);
  const deletes = sqlCalls.filter(function (call) {
    return /DELETE FROM public\.memberships/i.test(call.text);
  });
  assert.equal(deletes.length, 0);
});

test("listInactiveMembershipTenantIds returns existing inactive memberships", async function () {
  resetStore();
  assert.deepEqual(await listInactiveMembershipTenantIds(USER_ID), [SS_ID]);
});

async function saveMembershipsAndScopes(
  items: { tenantId: string; role?: string; userType?: string; slsmanCodes?: unknown }[]
) {
  resetUserSalesmanScopeEnsureForTests();
  await replaceMembershipsDetailed(
    USER_ID,
    items.map(function (row) {
      return { tenantId: row.tenantId, role: row.role };
    })
  );
  await saveMembershipSalesmanScopes(USER_ID, items);
}

function ssScopeSnapshot() {
  return salesmanScopes.filter(function (row) {
    return row.user_id === USER_ID && row.tenant_id === SS_ID;
  });
}

test("save keeps inactive salesman scope when payload omits or includes that tenant", async function () {
  resetStore();
  await saveMembershipsAndScopes([
    { tenantId: CPG_ID, role: "admin" },
    { tenantId: NEW_ID, role: "finance" },
  ]);
  assert.deepEqual(ssScopeSnapshot(), [
    { user_id: USER_ID, tenant_id: SS_ID, user_type: "salesman", slsman_codes: ["18"] },
  ]);
  assert.equal(
    memberships.filter(function (m) {
      return m.user_id === USER_ID && m.tenant_id === SS_ID;
    }).length,
    1
  );
  assert.equal(
    memberships.filter(function (m) {
      return m.user_id === USER_ID && m.tenant_id === NEW_ID;
    }).length,
    1
  );

  resetStore();
  await saveMembershipsAndScopes([
    { tenantId: CPG_ID, role: "admin" },
    { tenantId: SS_ID, role: "readonly", userType: "salesman", slsmanCodes: ["99"] },
    { tenantId: NEW_ID, role: "finance" },
  ]);
  assert.deepEqual(ssScopeSnapshot(), [
    { user_id: USER_ID, tenant_id: SS_ID, user_type: "salesman", slsman_codes: ["18"] },
  ]);
  assert.equal(
    memberships.filter(function (m) {
      return m.user_id === USER_ID && m.tenant_id === CPG_ID;
    }).length,
    1
  );
  assert.equal(
    memberships.filter(function (m) {
      return m.user_id === USER_ID && m.tenant_id === NEW_ID;
    }).length,
    1
  );
});

test("salesman-scope validation fails before any membership or scope write", async function () {
  resetStore();
  resetUserSalesmanScopeEnsureForTests();
  const beforeMemberships = memberships.slice();
  const beforeScopes = salesmanScopes.map(function (row) {
    return {
      user_id: row.user_id,
      tenant_id: row.tenant_id,
      user_type: row.user_type,
      slsman_codes: row.slsman_codes.slice(),
    };
  });
  await assert.rejects(
    function () {
      return validateMembershipSalesmanScopes(USER_ID, [
        { tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["18"] },
        { tenantId: DEAD_ID, userType: "salesman", slsmanCodes: ["18"] },
      ]);
    },
    function (err: unknown) {
      const row = err as { name?: string; status?: number; message?: string };
      return row.name === "ClientError" && row.status === 404 && row.message === "Tenant not found or inactive";
    }
  );
  assert.deepEqual(memberships, beforeMemberships);
  assert.deepEqual(salesmanScopes, beforeScopes);
});

test("listMembershipTenants and pickable tenants hide a soft-deleted tenant", async function () {
  resetStore();
  const BF_ID = "66666666-6666-6666-6666-666666666666";
  const SUP_ID = "77777777-7777-7777-7777-777777777777";
  tenants[BF_ID] = { id: BF_ID, name: "BF", company_tag: "bf", slug: "bf", active: true };
  tenants[SUP_ID] = { id: SUP_ID, name: "SUP", company_tag: "sup", slug: "sup", active: true };
  memberships = [
    { user_id: USER_ID, tenant_id: BF_ID, role: "admin" },
    { user_id: USER_ID, tenant_id: CPG_ID, role: "admin" },
    { user_id: USER_ID, tenant_id: SS_ID, role: "admin" },
    { user_id: USER_ID, tenant_id: SUP_ID, role: "admin" },
  ];
  salesmanScopes = [
    { user_id: USER_ID, tenant_id: BF_ID, user_type: "tenant_admin", slsman_codes: [] },
    { user_id: USER_ID, tenant_id: CPG_ID, user_type: "tenant_admin", slsman_codes: [] },
    { user_id: USER_ID, tenant_id: SS_ID, user_type: "salesman", slsman_codes: ["18"] },
    { user_id: USER_ID, tenant_id: SUP_ID, user_type: "tenant_admin", slsman_codes: [] },
  ];
  tenants[SS_ID] = Object.assign({}, tenants[SS_ID], { active: false, deleted_at: "2026-10-19T00:00:00Z" });

  assert.deepEqual(await listInactiveMembershipTenantIds(USER_ID), []);

  const listed = await listMembershipTenants(USER_ID);
  assert.deepEqual(
    listed.map(function (row) {
      return row.tenantCompanyTag;
    }),
    ["bf", "cpg", "sup"]
  );

  const pickable = await pickableTenantsForUser({ userId: USER_ID, isMaster: false });
  assert.deepEqual(
    pickable.map(function (row) {
      return row.company_tag;
    }),
    ["bf", "cpg", "sup"]
  );

  const active = await listActiveTenants();
  const activeTags = active.map(function (row) {
    return row.company_tag;
  });
  assert.equal(activeTags.indexOf("ss"), -1);
  assert.equal(activeTags.indexOf("cpg") >= 0, true);

  resetUserSalesmanScopeEnsureForTests();
  const saved = await replaceMembershipsDetailed(USER_ID, [
    { tenantId: BF_ID, role: "admin" },
    { tenantId: CPG_ID, role: "admin" },
    { tenantId: SUP_ID, role: "admin" },
  ]);
  await saveMembershipSalesmanScopes(USER_ID, [
    { tenantId: BF_ID, role: "admin", userType: "tenant_admin" },
    { tenantId: CPG_ID, role: "admin", userType: "tenant_admin" },
    { tenantId: SUP_ID, role: "admin", userType: "tenant_admin" },
  ]);
  assert.deepEqual(
    saved.map(function (row) {
      return row.tenantCompanyTag;
    }),
    ["bf", "cpg", "sup"]
  );
  const leftoverSs = memberships.filter(function (m) {
    return m.tenant_id === SS_ID;
  });
  assert.equal(leftoverSs.length, 0);
  assert.equal(
    salesmanScopes.filter(function (row) {
      return row.tenant_id === SS_ID;
    }).length,
    0
  );
});

test("setUserEmail collision with whitespace is 409 and does not UPDATE", async function () {
  resetStore();
  otherUserEmails = ["taken@example.com"];
  await assert.rejects(
    function () {
      return setUserEmail(USER_ID, "  taken@example.com  ");
    },
    function (err: unknown) {
      return !!(
        err &&
        (err as { name?: string; status?: number; message?: string }).name === "UserEmailError" &&
        (err as { status?: number }).status === 409 &&
        (err as { message?: string }).message === "That email can't be used. Choose a different email."
      );
    }
  );
});

test("setUserEmail collision with different case is 409 and does not UPDATE", async function () {
  resetStore();
  otherUserEmails = ["taken@example.com"];
  await assert.rejects(
    function () {
      return setUserEmail(USER_ID, "TAKEN@example.com");
    },
    function (err: unknown) {
      return !!(
        err &&
        (err as { name?: string; status?: number; message?: string }).name === "UserEmailError" &&
        (err as { status?: number }).status === 409 &&
        (err as { message?: string }).message === "That email can't be used. Choose a different email."
      );
    }
  );
  assert.equal(
    txnTexts.filter(function (text) {
      return text.indexOf("user_email_admin_commit") >= 0;
    }).length,
    1
  );
});

test("setUserEmail own address in different case is not a collision", async function () {
  resetStore();
  currentUserEmail = "cpg@example.com";
  otherUserEmails = ["cpg@example.com"];
  const user = await setUserEmail(USER_ID, "CPG@example.com");
  assert.ok(user);
});

test("setUserEmail writes inside one transaction with user then address locks", async function () {
  resetStore();
  await setUserEmail(USER_ID, "new@example.com");
  const locks = txnTexts.filter(function (text) {
    return /pg_advisory_xact_lock/i.test(text);
  });
  assert.equal(locks.length, 2);
  assert.match(locks[0], /hashtext\(/);
  assert.equal(/email:/.test(locks[0]), false);
  assert.match(locks[1], /email:/);
  const lockCalls = sqlCalls.filter(function (call) {
    return /pg_advisory_xact_lock/i.test(call.text);
  });
  assert.equal(lockCalls[0].values[0], 872012);
  assert.equal(txnTexts[txnTexts.length - 1].indexOf("user_email_admin_commit") >= 0, true);
});

test("setUserEmail re-saving the same email skips collision", async function () {
  resetStore();
  currentUserEmail = "pat@example.com";
  otherUserEmails = ["pat@example.com"];
  const user = await setUserEmail(USER_ID, "PAT@example.com");
  assert.ok(user);
});

test("resolveAdminUserEmailWrite is Master-only", async function () {
  resetStore();
  assert.equal(
    await resolveAdminUserEmailWrite({
      actorIsMaster: true,
      email: "  Pat@Example.com ",
    }),
    "pat@example.com"
  );
  await assert.rejects(
    function () {
      return resolveAdminUserEmailWrite({
        actorIsMaster: false,
        email: "pat@example.com",
      });
    },
    function (err: unknown) {
      return !!(err && (err as { name?: string; status?: number; message?: string }).name === "UserEmailError" &&
        (err as { status?: number }).status === 403 &&
        (err as { message?: string }).message === "Forbidden");
    }
  );
});
