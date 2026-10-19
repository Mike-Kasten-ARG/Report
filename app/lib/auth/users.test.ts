import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

const USER_ID = "11111111-1111-1111-1111-111111111111";
const CPG_ID = "22222222-2222-2222-2222-222222222222";
const SS_ID = "33333333-3333-3333-3333-333333333333";
const NEW_ID = "44444444-4444-4444-4444-444444444444";
const DEAD_ID = "55555555-5555-5555-5555-555555555555";

type MembershipRow = { user_id: string; tenant_id: string; role: string };
type TabGrantRow = { user_id: string; tenant_id: string; allowed_tabs: string[] };

const tenants: Record<string, Record<string, unknown>> = {
  [CPG_ID]: { id: CPG_ID, name: "CPG Co", company_tag: "cpg", slug: "cpg", active: true },
  [SS_ID]: { id: SS_ID, name: "Supply Solutions", company_tag: "ss", slug: "ss", active: false },
  [NEW_ID]: { id: NEW_ID, name: "New Tenant", company_tag: "new", slug: "new", active: true },
  [DEAD_ID]: { id: DEAD_ID, name: "Dead Tenant", company_tag: "dead", slug: "dead", active: false },
};

const sqlCalls: { text: string; values: unknown[] }[] = [];
let memberships: MembershipRow[] = [];
let tabGrants: TabGrantRow[] = [];

function resetStore() {
  sqlCalls.length = 0;
  memberships = [
    { user_id: USER_ID, tenant_id: CPG_ID, role: "admin" },
    { user_id: USER_ID, tenant_id: SS_ID, role: "readonly" },
  ];
  tabGrants = [
    { user_id: USER_ID, tenant_id: CPG_ID, allowed_tabs: ["home"] },
    { user_id: USER_ID, tenant_id: SS_ID, allowed_tabs: ["invoices"] },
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

function createSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    sqlCalls.push({ text: text, values: values });

    if (/FROM\s+public\.users/i.test(text) && /CAST\(id AS text\)/i.test(text)) {
      return Promise.resolve([
        {
          id: USER_ID,
          username: "cpg",
          password_hash: "x",
          is_master: false,
          force_demo: false,
          active: true,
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
          return row && row.active === true;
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
      if (tenant && tenant.active === true) return Promise.resolve([tenant]);
      return Promise.resolve([]);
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

    return Promise.resolve([]);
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

before(async function () {
  ({ mapTenant, replaceMembershipsDetailed } = await import("./users"));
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
