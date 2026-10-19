import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIT_ACTIONS } from "../audit/actions";

const SS_ID = "33333333-3333-3333-3333-333333333333";
const CPG_ID = "22222222-2222-2222-2222-222222222222";
const BF_ID = "66666666-6666-6666-6666-666666666666";
const SUP_ID = "77777777-7777-7777-7777-777777777777";
const ACTOR_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

type TenantRec = {
  id: string;
  name: string;
  slug: string;
  company_tag: string;
  active: boolean;
  deleted_at: string | null;
};

const tenants: Record<string, TenantRec> = {};
const sqlCalls: { text: string; values: unknown[] }[] = [];
let memberships: { user_id: string; tenant_id: string }[] = [];
let salesmanScope: { tenant_id: string }[] = [];
let crmSalesman: { tenant_id: string }[] = [];
let tabPerms: { tenant_id: string }[] = [];
let groupDefaults: { tenant_id: string }[] = [];
let productAccess: { tenant_id: string }[] = [];
let auditRows: Record<string, unknown>[] = [];

function resetStore() {
  sqlCalls.length = 0;
  auditRows = [];
  tenants[SS_ID] = {
    id: SS_ID,
    name: "Supply Solutions",
    slug: "ss",
    company_tag: "ss",
    active: true,
    deleted_at: null,
  };
  tenants[CPG_ID] = {
    id: CPG_ID,
    name: "CPG Co",
    slug: "cpg",
    company_tag: "cpg",
    active: true,
    deleted_at: null,
  };
  tenants[BF_ID] = { id: BF_ID, name: "BF", slug: "bf", company_tag: "bf", active: true, deleted_at: null };
  tenants[SUP_ID] = { id: SUP_ID, name: "SUP", slug: "sup", company_tag: "sup", active: true, deleted_at: null };
  memberships = [
    { user_id: ACTOR_ID, tenant_id: BF_ID },
    { user_id: ACTOR_ID, tenant_id: CPG_ID },
    { user_id: ACTOR_ID, tenant_id: SS_ID },
    { user_id: ACTOR_ID, tenant_id: SUP_ID },
  ];
  salesmanScope = [{ tenant_id: SS_ID }, { tenant_id: CPG_ID }];
  crmSalesman = [{ tenant_id: SS_ID }];
  tabPerms = [{ tenant_id: SS_ID }];
  groupDefaults = [{ tenant_id: SS_ID }];
  productAccess = [{ tenant_id: SS_ID }];
}

function handleSql(text: string, values: unknown[]) {
  sqlCalls.push({ text: text, values: values });

  if (/has_table_privilege/i.test(text)) {
    return [{ can_insert: true, can_update: true }];
  }

  if (/FROM\s+public\.tenants/i.test(text) && /id =/i.test(text) && /deleted_at IS NULL/i.test(text) && !/COUNT/i.test(text) && !/UPDATE/i.test(text)) {
    const id = String(values[0] || "");
    const tenant = tenants[id];
    if (tenant && !tenant.deleted_at) return [tenant];
    return [];
  }

  if (/FROM\s+public\.tenants/i.test(text) && /deleted_at IS NULL/i.test(text) && !/COUNT/i.test(text) && !/UPDATE/i.test(text)) {
    return Object.keys(tenants)
      .map(function (id) {
        return tenants[id];
      })
      .filter(function (tenant) {
        return !tenant.deleted_at;
      })
      .sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
  }

  if (/WITH\s+target AS/i.test(text) && /deleted_at IS NULL/i.test(text) && /INSERT INTO public\.audit_events/i.test(text)) {
    const id = String(values[0] || "");
    const tenant = tenants[id];
    const emptyCounts = {
      memberships: 0,
      user_salesman_scope: 0,
      crm_user_salesman: 0,
      membership_tab_permissions: 0,
      user_group_default_report: 0,
      tenant_product_access: 0,
      audit_n: 0,
    };
    if (!tenant || tenant.deleted_at) {
      return [Object.assign({ status: "not_found" }, emptyCounts)];
    }
    let activeN = 0;
    Object.keys(tenants).forEach(function (tid) {
      if (tenants[tid].active && !tenants[tid].deleted_at && tenants[tid].company_tag) activeN += 1;
    });
    if (tenant.active && activeN <= 1) {
      return [Object.assign({ status: "last_active" }, emptyCounts)];
    }
    const counts = {
      memberships: memberships.filter(function (row) { return row.tenant_id === id; }).length,
      user_salesman_scope: salesmanScope.filter(function (row) { return row.tenant_id === id; }).length,
      crm_user_salesman: crmSalesman.filter(function (row) { return row.tenant_id === id; }).length,
      membership_tab_permissions: tabPerms.filter(function (row) { return row.tenant_id === id; }).length,
      user_group_default_report: groupDefaults.filter(function (row) { return row.tenant_id === id; }).length,
      tenant_product_access: productAccess.filter(function (row) { return row.tenant_id === id; }).length,
    };
    memberships = memberships.filter(function (row) { return row.tenant_id !== id; });
    salesmanScope = salesmanScope.filter(function (row) { return row.tenant_id !== id; });
    crmSalesman = crmSalesman.filter(function (row) { return row.tenant_id !== id; });
    tabPerms = tabPerms.filter(function (row) { return row.tenant_id !== id; });
    groupDefaults = groupDefaults.filter(function (row) { return row.tenant_id !== id; });
    productAccess = productAccess.filter(function (row) { return row.tenant_id !== id; });
    tenant.active = false;
    tenant.deleted_at = "2026-10-19T13:00:00Z";
    auditRows.push({
      action: values[3],
      after: JSON.stringify({
        tenantId: tenant.id,
        name: tenant.name,
        companyTag: tenant.company_tag,
        slug: tenant.slug,
        active: false,
        counts: counts,
      }),
      actor: values[2],
      tenantId: tenant.id,
    });
    return [
      Object.assign(
        {
          status: "ok",
          audit_n: 1,
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          company_tag: tenant.company_tag,
          active: tenant.active,
        },
        counts
      ),
    ];
  }

  return [];
}

function createSql() {
  const sql = function (strings: TemplateStringsArray | string, ...values: unknown[]) {
    const parts = typeof strings === "string" ? [strings] : Array.from(strings);
    const text = parts.join(" ");
    return Promise.resolve(handleSql(text, values));
  };
  const tagged = sql as unknown as {
    transaction: (queries: unknown[]) => Promise<unknown[]>;
  };
  tagged.transaction = async function (queries) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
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

let confirmMatchesTenant: typeof import("./tenantDelete").confirmMatchesTenant;
let parseTenantDeleteConfirm: typeof import("./tenantDelete").parseTenantDeleteConfirm;
let deleteManagedTenant: typeof import("./tenantDelete").deleteManagedTenant;
let listManagedTenants: typeof import("./tenantStore").listManagedTenants;
let getManagedTenant: typeof import("./tenantStore").getManagedTenant;

before(async function () {
  ({ confirmMatchesTenant, parseTenantDeleteConfirm, deleteManagedTenant } = await import("./tenantDelete"));
  ({ listManagedTenants, getManagedTenant } = await import("./tenantStore"));
});

test("confirm id must match tenant id or company tag", function () {
  const tenant = { id: SS_ID, company_tag: "ss", slug: "ss" };
  assert.equal(confirmMatchesTenant("ss", tenant), true);
  assert.equal(confirmMatchesTenant(SS_ID, tenant), true);
  assert.equal(confirmMatchesTenant("SS", tenant), true);
  assert.equal(confirmMatchesTenant("supply-solutions", { id: SS_ID, company_tag: "ss", slug: "supply-solutions" }), true);
  assert.equal(confirmMatchesTenant("cpg", tenant), false);
  assert.equal(confirmMatchesTenant("", tenant), false);
  assert.equal(parseTenantDeleteConfirm({ confirmId: " ss " }), "ss");
  assert.equal(parseTenantDeleteConfirm({ confirm: "x" }), "x");
});

test("wrong confirm id is rejected before any delete", async function () {
  resetStore();
  await assert.rejects(
    function () {
      return deleteManagedTenant({
        tenantId: SS_ID,
        confirmId: "nope",
        actorUserId: ACTOR_ID,
        actorUsername: "master",
      });
    },
    { message: "Confirm id does not match" }
  );
  assert.equal(memberships.filter(function (row) { return row.tenant_id === SS_ID; }).length, 1);
  assert.equal(auditRows.length, 0);
  assert.equal(tenants[SS_ID].deleted_at, null);
  assert.equal(tenants[SS_ID].active, true);
});

test("soft-delete marks inactive + deleted_at, removes memberships/scope/entitlements, and writes audit counts", async function () {
  resetStore();
  const result = await deleteManagedTenant({
    tenantId: SS_ID,
    confirmId: "ss",
    actorUserId: ACTOR_ID,
    actorUsername: "master",
  });

  assert.equal(result.tenant.active, false);
  assert.equal(tenants[SS_ID].active, false);
  assert.ok(tenants[SS_ID].deleted_at);
  assert.deepEqual(result.counts, {
    memberships: 1,
    user_salesman_scope: 1,
    crm_user_salesman: 1,
    membership_tab_permissions: 1,
    user_group_default_report: 1,
    tenant_product_access: 1,
  });
  assert.equal(memberships.filter(function (row) { return row.tenant_id === SS_ID; }).length, 0);
  assert.equal(salesmanScope.filter(function (row) { return row.tenant_id === SS_ID; }).length, 0);
  assert.equal(productAccess.length, 0);
  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].action, AUDIT_ACTIONS.TENANT_DELETED);
  const after = JSON.parse(String(auditRows[0].after || "{}"));
  assert.equal(after.companyTag, "ss");
  assert.equal(after.counts.memberships, 1);
  assert.equal(after.counts.user_salesman_scope, 1);
  assert.equal(after.counts.tenant_product_access, 1);

  const txnCalls = sqlCalls.filter(function (call) {
    return /WITH\s+target AS/i.test(call.text);
  });
  assert.equal(txnCalls.length, 1);
  assert.match(txnCalls[0].text, /deleted_at IS NULL/);
  assert.match(txnCalls[0].text, /RETURNING 1/);
  assert.match(txnCalls[0].text, /INSERT INTO public\.audit_events/);

  const listed = await listManagedTenants();
  assert.deepEqual(
    listed.map(function (row) { return row.company_tag; }).sort(),
    ["bf", "cpg", "sup"]
  );
  assert.equal(await getManagedTenant(SS_ID), null);
});

test("double submit returns 404 and does not write a second audit row", async function () {
  resetStore();
  const first = await deleteManagedTenant({
    tenantId: SS_ID,
    confirmId: SS_ID,
    actorUserId: ACTOR_ID,
    actorUsername: "master",
  });
  assert.equal(first.tenant.active, false);
  assert.equal(auditRows.length, 1);
  await assert.rejects(
    function () {
      return deleteManagedTenant({
        tenantId: SS_ID,
        confirmId: "ss",
        actorUserId: ACTOR_ID,
        actorUsername: "master",
      });
    },
    { message: "Tenant not found" }
  );
  assert.equal(auditRows.length, 1);
  assert.ok(tenants[SS_ID].deleted_at);
});

test("last active tenant cannot be deleted and writes no audit row", async function () {
  resetStore();
  Object.keys(tenants).forEach(function (id) {
    if (id !== SS_ID) {
      tenants[id].active = false;
    }
  });
  await assert.rejects(
    function () {
      return deleteManagedTenant({
        tenantId: SS_ID,
        confirmId: "ss",
        actorUserId: ACTOR_ID,
        actorUsername: "master",
      });
    },
    { message: "Cannot delete the last active tenant" }
  );
  assert.equal(tenants[SS_ID].deleted_at, null);
  assert.equal(tenants[SS_ID].active, true);
  assert.equal(auditRows.length, 0);
  assert.equal(memberships.filter(function (row) { return row.tenant_id === SS_ID; }).length, 1);
});

const PROD_DELETE_TABLES = [
  "public.tenants",
  "public.memberships",
  "public.user_salesman_scope",
  "public.crm_user_salesman",
  "public.membership_tab_permissions",
  "public.user_group_default_report",
  "public.tenant_product_access",
  "public.audit_events",
];

test("delete statement does not reference tables missing from the known prod set", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/auth/tenantDelete.ts"), "utf8");
  assert.doesNotMatch(src, /crm_user_access/i);
  const refs = src.match(/public\.[a-z0-9_]+/gi) || [];
  assert.ok(refs.length > 0);
  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i].toLowerCase();
    assert.ok(PROD_DELETE_TABLES.indexOf(ref) >= 0, "delete SQL references table not in prod set: " + ref);
  }
});

test("owner migration file has the approved deleted_at DDL and is not runtime ALTER", function () {
  const sql = readFileSync(join(process.cwd(), "app/lib/tenants/schema.sql"), "utf8");
  assert.match(sql, /ALTER TABLE public\.tenants ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;/);
  assert.match(
    sql,
    /CREATE INDEX IF NOT EXISTS tenants_deleted_at_idx\s+ON public\.tenants \(deleted_at\)\s+WHERE deleted_at IS NOT NULL;/
  );
  assert.match(sql, /BEFORE deploy/);
  const del = readFileSync(join(process.cwd(), "app/lib/auth/tenantDelete.ts"), "utf8");
  assert.doesNotMatch(del, /ALTER TABLE public\.tenants/);
});
