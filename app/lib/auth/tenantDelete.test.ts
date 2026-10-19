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
let crmAccess: { tenant_id: string }[] = [];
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
  crmAccess = [{ tenant_id: SS_ID }];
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

  if (/COUNT\(\*\)/i.test(text) && /FROM\s+public\.tenants/i.test(text) && /active IS TRUE/i.test(text)) {
    let n = 0;
    Object.keys(tenants).forEach(function (id) {
      if (tenants[id].active && !tenants[id].deleted_at && tenants[id].company_tag) n += 1;
    });
    return [{ n: n }];
  }

  if (/COUNT\(\*\)/i.test(text) && /memberships/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: memberships.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /user_salesman_scope/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: salesmanScope.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /crm_user_salesman/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: crmSalesman.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /membership_tab_permissions/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: tabPerms.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /user_group_default_report/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: groupDefaults.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /tenant_product_access/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: productAccess.filter(function (row) { return row.tenant_id === id; }).length }];
  }
  if (/COUNT\(\*\)/i.test(text) && /crm_user_access/i.test(text)) {
    const id = String(values[0] || "");
    return [{ n: crmAccess.filter(function (row) { return row.tenant_id === id; }).length }];
  }

  if (/LIMIT 0/i.test(text)) return [];

  if (/DELETE FROM public\.memberships/i.test(text)) {
    const id = String(values[0] || "");
    memberships = memberships.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.user_salesman_scope/i.test(text)) {
    const id = String(values[0] || "");
    salesmanScope = salesmanScope.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.crm_user_salesman/i.test(text)) {
    const id = String(values[0] || "");
    crmSalesman = crmSalesman.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.membership_tab_permissions/i.test(text)) {
    const id = String(values[0] || "");
    tabPerms = tabPerms.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.user_group_default_report/i.test(text)) {
    const id = String(values[0] || "");
    groupDefaults = groupDefaults.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.tenant_product_access/i.test(text)) {
    const id = String(values[0] || "");
    productAccess = productAccess.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }
  if (/DELETE FROM public\.crm_user_access/i.test(text)) {
    const id = String(values[0] || "");
    crmAccess = crmAccess.filter(function (row) { return row.tenant_id !== id; });
    return [];
  }

  if (/UPDATE public\.tenants/i.test(text) && /deleted_at = now\(\)/i.test(text)) {
    const id = String(values[0] || "");
    const tenant = tenants[id];
    if (!tenant || tenant.deleted_at) return [];
    tenant.active = false;
    tenant.deleted_at = "2026-10-19T13:00:00Z";
    return [tenant];
  }

  if (/INSERT INTO public\.audit_events/i.test(text)) {
    auditRows.push({
      action: values[3],
      after: values[8],
      actor: values[2],
      tenantId: values[0],
    });
    return [];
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
    crm_user_access: 1,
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

  const txnCalls = sqlCalls.filter(function () {
    return true;
  });
  assert.ok(txnCalls.some(function (call) { return /sql\.transaction|deleted_at = now\(\)/i.test(call.text); }));

  const listed = await listManagedTenants();
  assert.deepEqual(
    listed.map(function (row) { return row.company_tag; }).sort(),
    ["bf", "cpg", "sup"]
  );
  assert.equal(await getManagedTenant(SS_ID), null);
});

test("owner migration file has the approved deleted_at DDL and is not runtime ALTER", function () {
  const sql = readFileSync(join(process.cwd(), "app/lib/tenants/schema.sql"), "utf8");
  assert.match(sql, /ALTER TABLE public\.tenants ADD COLUMN deleted_at timestamptz NULL;/);
  assert.match(
    sql,
    /CREATE INDEX IF NOT EXISTS tenants_deleted_at_idx\s+ON public\.tenants \(deleted_at\)\s+WHERE deleted_at IS NOT NULL;/
  );
  assert.match(sql, /BEFORE deploy/);
  const del = readFileSync(join(process.cwd(), "app/lib/auth/tenantDelete.ts"), "utf8");
  assert.doesNotMatch(del, /ALTER TABLE public\.tenants/);
});
