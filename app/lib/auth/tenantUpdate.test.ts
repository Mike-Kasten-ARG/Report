import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIT_ACTIONS } from "../audit/actions";
import { TAG_KEYED_TABLES } from "../tenants/tagKeyedTables";
import { TENANT_SLUG_TAKEN, TENANT_TAG_HAS_DATA, TENANT_TAG_TAKEN } from "./tenantMaster";

const SS_ID = "33333333-3333-3333-3333-333333333333";
const CPG_ID = "22222222-2222-2222-2222-222222222222";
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
let auditRows: Record<string, unknown>[] = [];
let footprintTables: string[] = [];
let failAudit = false;
let failCount = false;

function resetStore() {
  sqlCalls.length = 0;
  auditRows = [];
  footprintTables = [];
  failAudit = false;
  failCount = false;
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
}

function handleSql(text: string, values: unknown[]) {
  sqlCalls.push({ text: text, values: values });

  if (/has_table_privilege/i.test(text)) {
    return [{ can_insert: true, can_update: true }];
  }

  if (/\$tenant_update\$/i.test(text) || (/FOR UPDATE/i.test(text) && /INSERT INTO public\.audit_events/i.test(text))) {
    const id = SS_ID;
    const tenant = tenants[id];
    if (!tenant || tenant.deleted_at) throw new Error("TENANT_NOT_FOUND");
    const newName = (text.match(/v_new_name text := '([^']*)'/) || [])[1] || tenant.name;
    const newSlug = (text.match(/v_new_slug text := '([^']*)'/) || [])[1] || tenant.slug;
    const newTag = (text.match(/v_new_tag text := '([^']*)'/) || [])[1] || tenant.company_tag;
    if (newTag.toLowerCase() !== tenant.company_tag.toLowerCase()) {
      const clash = Object.keys(tenants).some(function (tid) {
        return tid !== id && tenants[tid].company_tag.toLowerCase() === newTag.toLowerCase();
      });
      if (clash) throw new Error("TAG_TAKEN");
      if (failCount) throw new Error("TAG_LOOKUP_FAILED");
      if (footprintTables.length) throw new Error("TAG_HAS_DATA:" + footprintTables[0]);
    }
    if (newSlug.toLowerCase() !== tenant.slug.toLowerCase()) {
      const clash = Object.keys(tenants).some(function (tid) {
        return tid !== id && tenants[tid].slug.toLowerCase() === newSlug.toLowerCase();
      });
      if (clash) throw new Error("SLUG_TAKEN");
    }
    if (failAudit) throw new Error("audit failed");
    const before = { name: tenant.name, slug: tenant.slug, companyTag: tenant.company_tag };
    tenant.name = newName;
    tenant.slug = newSlug;
    tenant.company_tag = newTag;
    auditRows.push({
      action: AUDIT_ACTIONS.TENANT_UPDATE,
      before: before,
      after: { name: newName, slug: newSlug, companyTag: newTag },
    });
    return [];
  }

  if (/to_regclass\(/i.test(text) && /SELECT/i.test(text)) {
    const row: Record<string, unknown> = {};
    for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
      row[TAG_KEYED_TABLES[i].table] = true;
    }
    return [row];
  }

  if (/SELECT COUNT\(\*\)::int AS n FROM public\./i.test(text)) {
    if (failCount) throw new Error("permission denied for table nte_invoice_h");
    const hit = footprintTables.some(function (table) {
      return text.indexOf("public." + table + " ") >= 0 || text.indexOf("public." + table + "\n") >= 0;
    });
    return [{ n: hit ? 3 : 0 }];
  }

  if (/FROM\s+public\.tenants/i.test(text) && /id =/i.test(text) && /deleted_at IS NULL/i.test(text) && !/UPDATE/i.test(text)) {
    const id = String(values[0] || SS_ID);
    const tenant = tenants[id];
    if (tenant && !tenant.deleted_at) return [tenant];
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
    query: (text: string, params?: unknown[]) => Promise<unknown>;
  };
  tagged.transaction = async function (queries) {
    const out: unknown[] = [];
    for (let i = 0; i < queries.length; i++) out.push(await queries[i]);
    return out;
  };
  tagged.query = function (text, params) {
    return Promise.resolve(handleSql(text, params || []));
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

let updateManagedTenantIdentity: typeof import("./tenantUpdate").updateManagedTenantIdentity;
let probeTagKeyedFootprint: typeof import("./tenantUpdate").probeTagKeyedFootprint;
let buildTenantIdentityUpdateSql: typeof import("./tenantUpdate").buildTenantIdentityUpdateSql;

before(async function () {
  ({ updateManagedTenantIdentity, probeTagKeyedFootprint, buildTenantIdentityUpdateSql } = await import("./tenantUpdate"));
});

test("name and slug update writes one audit row with before/after in the same transaction", async function () {
  resetStore();
  const result = await updateManagedTenantIdentity(
    SS_ID,
    { name: "Supply", slug: "supply" },
    { actorUserId: ACTOR_ID, actorUsername: "master" }
  );
  assert.equal(result.name, "Supply");
  assert.equal(result.slug, "supply");
  assert.equal(result.company_tag, "ss");
  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].action, AUDIT_ACTIONS.TENANT_UPDATE);
  assert.deepEqual(auditRows[0].before, { name: "Supply Solutions", slug: "ss", companyTag: "ss" });
  assert.deepEqual(auditRows[0].after, { name: "Supply", slug: "supply", companyTag: "ss" });
  const txn = sqlCalls.filter(function (call) {
    return /\$tenant_update\$/i.test(call.text);
  });
  assert.equal(txn.length, 1);
  assert.match(txn[0].text, /deleted_at IS NULL/);
  assert.match(txn[0].text, /FOR UPDATE/);
  assert.match(txn[0].text, /LOWER\(TRIM\(slug\)\)/);
  assert.match(txn[0].text, /LOWER\(TRIM\(company_tag\)\)/);
  assert.match(txn[0].text, /INSERT INTO public\.audit_events/);
  assert.doesNotMatch(txn[0].text, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
});

test("slug collision is case-insensitive and includes a deleted tenant", async function () {
  resetStore();
  tenants[CPG_ID].deleted_at = "2026-10-19T00:00:00Z";
  tenants[CPG_ID].slug = "sup";
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { slug: "SUP" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_SLUG_TAKEN }
  );
  assert.equal(tenants[SS_ID].slug, "ss");
  assert.equal(auditRows.length, 0);

  resetStore();
  tenants[CPG_ID].slug = "supply";
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { slug: "Supply" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_SLUG_TAKEN }
  );
  assert.equal(tenants[SS_ID].slug, "ss");
  assert.equal(auditRows.length, 0);
});

test("tag rename is blocked when any tag-keyed table has a row", async function () {
  resetStore();
  footprintTables = ["nte_invoice_h"];
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { companyTag: "ssty" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_TAG_HAS_DATA }
  );
  assert.equal(tenants[SS_ID].company_tag, "ss");
  assert.equal(auditRows.length, 0);
});

test("in-transaction COUNT re-check refuses a rename when rows appear after the GET probe", async function () {
  resetStore();
  const pre = await probeTagKeyedFootprint("ss");
  assert.equal(pre.empty, true);
  footprintTables = ["import_health_snapshots"];
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { companyTag: "ssty" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_TAG_HAS_DATA }
  );
  assert.equal(tenants[SS_ID].company_tag, "ss");
  assert.equal(auditRows.length, 0);
});

test("lookup error during the in-transaction COUNT refuses the tag rename without leaking", async function () {
  resetStore();
  failCount = true;
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { companyTag: "ssty" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_TAG_HAS_DATA }
  );
  assert.equal(tenants[SS_ID].company_tag, "ss");
  assert.equal(auditRows.length, 0);
});

test("empty tenant can rename tag when unique including deleted tenants", async function () {
  resetStore();
  const result = await updateManagedTenantIdentity(
    SS_ID,
    { companyTag: "ssty" },
    { actorUserId: ACTOR_ID, actorUsername: "master" }
  );
  assert.equal(result.company_tag, "ssty");
  assert.equal(auditRows.length, 1);
  assert.equal((auditRows[0].after as { companyTag?: string }).companyTag, "ssty");
});

test("new tag that matches a deleted tenant is rejected", async function () {
  resetStore();
  tenants[CPG_ID].deleted_at = "2026-10-19T00:00:00Z";
  tenants[CPG_ID].company_tag = "oldcpg";
  await assert.rejects(
    function () {
      return updateManagedTenantIdentity(SS_ID, { companyTag: "OLDCPG" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
    },
    { message: TENANT_TAG_TAKEN }
  );
  assert.equal(auditRows.length, 0);
});

test("audit failure rolls back the tenant row", async function () {
  resetStore();
  failAudit = true;
  await assert.rejects(function () {
    return updateManagedTenantIdentity(SS_ID, { name: "Nope" }, { actorUserId: ACTOR_ID, actorUsername: "master" });
  }, /audit failed/);
  assert.equal(tenants[SS_ID].name, "Supply Solutions");
  assert.equal(auditRows.length, 0);
});

test("generated SQL re-checks COUNT(*) for every tag-keyed table inside the locked transaction", function () {
  const sql = buildTenantIdentityUpdateSql({
    tenantId: SS_ID,
    name: "SS",
    slug: "ss",
    companyTag: "ssty",
    actorUserId: ACTOR_ID,
    actorUsername: "master",
  });
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /SELECT COUNT\(\*\)::bigint FROM %s WHERE TRIM\((?:tenant_id|company_tag)::text\) = \$1/);
  assert.match(sql, /IF v_n IS NULL THEN/);
  assert.match(sql, /IF v_n <> 0 THEN/);
  assert.match(sql, /EXCEPTION WHEN OTHERS THEN/);
  assert.match(sql, /TAG_LOOKUP_FAILED/);
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    assert.match(sql, new RegExp("to_regclass\\('public\\." + TAG_KEYED_TABLES[i].table + "'\\)"));
  }
  const forUpdateAt = sql.indexOf("FOR UPDATE");
  const firstCountAt = sql.indexOf("SELECT COUNT(*)::bigint");
  assert.ok(forUpdateAt >= 0 && firstCountAt > forUpdateAt);
  assert.doesNotMatch(sql, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
  const src = readFileSync(join(process.cwd(), "app/lib/auth/tenantUpdate.ts"), "utf8");
  assert.match(src, /sql\.transaction/);
  assert.match(src, /deleted_at IS NULL/);
});

test("probeTagKeyedFootprint reports empty vs hit tables and fails closed on lookup error", async function () {
  resetStore();
  let out = await probeTagKeyedFootprint("ss");
  assert.equal(out.empty, true);
  footprintTables = ["import_health_snapshots"];
  out = await probeTagKeyedFootprint("ss");
  assert.equal(out.empty, false);
  assert.ok(out.tables.indexOf("import_health_snapshots") >= 0);
  failCount = true;
  await assert.rejects(
    function () {
      return probeTagKeyedFootprint("ss");
    },
    { message: TENANT_TAG_HAS_DATA }
  );
});
