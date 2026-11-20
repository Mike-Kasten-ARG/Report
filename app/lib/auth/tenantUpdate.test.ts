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
let afterReadMutate: (() => void) | null = null;

function resetStore() {
  sqlCalls.length = 0;
  auditRows = [];
  footprintTables = [];
  failAudit = false;
  failCount = false;
  afterReadMutate = null;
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

function isIdentitySql(text: string) {
  return /FOR UPDATE/i.test(text) && /INSERT INTO public\.audit_events/i.test(text);
}

function handleSql(text: string, values: unknown[]) {
  sqlCalls.push({ text: text, values: values });

  if (/has_table_privilege/i.test(text)) {
    return [{ can_insert: true, can_update: true }];
  }

  if (isIdentitySql(text)) {
    const id = String(values[0] || SS_ID);
    const tenant = tenants[id];
    if (!tenant || tenant.deleted_at) {
      return [{ status: "TENANT_NOT_FOUND" }];
    }
    const slugChanging = !!values[1];
    const newSlug = String(values[2]);
    const tagChanging = !!values[3];
    const newTag = String(values[4]);
    const newName = String(values[5]);
    const nameChanging = values.length > 11 ? !!values[11] : true;
    if (tagChanging) {
      const clash = Object.keys(tenants).some(function (tid) {
        return tid !== id && tenants[tid].company_tag.toLowerCase() === newTag.toLowerCase();
      });
      if (clash) return [{ status: "TAG_TAKEN" }];
      if (failCount) throw new Error("TAG_LOOKUP_FAILED");
      if (footprintTables.length) return [{ status: "TAG_HAS_DATA" }];
    }
    if (slugChanging) {
      const clash = Object.keys(tenants).some(function (tid) {
        return tid !== id && tenants[tid].slug.toLowerCase() === newSlug.toLowerCase();
      });
      if (clash) return [{ status: "SLUG_TAKEN" }];
    }
    if (failAudit) throw new Error("audit failed");
    const before = { name: tenant.name, slug: tenant.slug, companyTag: tenant.company_tag };
    if (nameChanging) tenant.name = newName;
    if (slugChanging) tenant.slug = newSlug;
    if (tagChanging) tenant.company_tag = newTag;
    const after = { name: tenant.name, slug: tenant.slug, companyTag: tenant.company_tag };
    auditRows.push({
      action: values[8],
      before: before,
      after: after,
      ip: values[9],
      userAgent: values[10],
    });
    return [
      {
        status: "ok",
        audit_n: 1,
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        company_tag: tenant.company_tag,
      },
    ];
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
    const snapshot =
      tenant && !tenant.deleted_at
        ? {
            id: tenant.id,
            name: tenant.name,
            slug: tenant.slug,
            company_tag: tenant.company_tag,
            active: tenant.active,
            deleted_at: tenant.deleted_at,
          }
        : null;
    if (afterReadMutate) {
      afterReadMutate();
      afterReadMutate = null;
    }
    if (snapshot) return [snapshot];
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
let buildTenantIdentityUpdateQuery: typeof import("./tenantUpdate").buildTenantIdentityUpdateQuery;
let buildTenantIdentityUpdateSql: typeof import("./tenantUpdate").buildTenantIdentityUpdateSql;

before(async function () {
  ({
    updateManagedTenantIdentity,
    probeTagKeyedFootprint,
    buildTenantIdentityUpdateQuery,
    buildTenantIdentityUpdateSql,
  } = await import("./tenantUpdate"));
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
    return isIdentitySql(call.text);
  });
  assert.equal(txn.length, 1);
  assert.match(txn[0].text, /deleted_at IS NULL/);
  assert.match(txn[0].text, /FOR UPDATE/);
  assert.match(txn[0].text, /LOWER\(TRIM\(t\.slug\)\)/);
  assert.match(txn[0].text, /LOWER\(TRIM\(t\.company_tag\)\)/);
  assert.match(txn[0].text, /INSERT INTO public\.audit_events/);
  assert.match(txn[0].text, /\bip\b/);
  assert.match(txn[0].text, /user_agent/);
  assert.equal(txn[0].values[5], "Supply");
  assert.equal(txn[0].values[2], "supply");
  assert.doesNotMatch(txn[0].text, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
  assert.doesNotMatch(txn[0].text, /\$tenant_update\$/);
  assert.equal(txn[0].text.indexOf("Supply") < 0, true);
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
  const query = buildTenantIdentityUpdateQuery({
    tenantId: SS_ID,
    name: "SS",
    slug: "ss",
    companyTag: "ssty",
    slugChanging: false,
    tagChanging: true,
    actorUserId: ACTOR_ID,
    actorUsername: "master",
    presentTables: TAG_KEYED_TABLES,
  });
  const sql = query.text;
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /SELECT COUNT\(\*\)::bigint FROM public\./);
  assert.match(sql, /TRIM\((?:tenant_id|company_tag)::text\)/);
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    assert.match(sql, new RegExp("public\\." + TAG_KEYED_TABLES[i].table + "\\b"));
  }
  assert.match(sql, /public\.terms_csv/);
  assert.match(sql, /TRIM\(tenant_id::text\) = TRIM\(\(SELECT company_tag FROM locked\)\)/);
  const forUpdateAt = sql.indexOf("FOR UPDATE");
  const firstCountAt = sql.indexOf("SELECT COUNT(*)::bigint");
  assert.ok(forUpdateAt >= 0 && firstCountAt > forUpdateAt);
  assert.doesNotMatch(sql, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
  assert.doesNotMatch(sql, /\$tenant_update\$/);
  assert.equal(query.values[5], "SS");
  assert.equal(query.values[4], "ssty");
  assert.equal(sql.indexOf("ssty") < 0, true);
  assert.equal(sql.indexOf("'SS'") < 0, true);
  const src = readFileSync(join(process.cwd(), "app/lib/auth/tenantUpdate.ts"), "utf8");
  assert.match(src, /sql\.transaction/);
  assert.match(src, /deleted_at IS NULL/);
  assert.doesNotMatch(src, /sqlLit/);
  assert.doesNotMatch(src, /\$tenant_update\$/);
  assert.match(sql, /slug = CASE WHEN \$2::boolean THEN \$3::text ELSE t\.slug END/);
  assert.match(sql, /company_tag = CASE WHEN \$4::boolean THEN \$5::text ELSE t\.company_tag END/);
  assert.match(sql, /name = CASE WHEN \$12::boolean THEN \$6::text ELSE t\.name END/);
  assert.equal(typeof buildTenantIdentityUpdateSql, "function");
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

test("name with dollar-quotes, quotes, semicolons and backslashes round-trips as a bound parameter", async function () {
  resetStore();
  const nasty = "Acme $tenant_update$; DROP TABLE tenants; -- \\quotes\\ 'name'";
  const result = await updateManagedTenantIdentity(
    SS_ID,
    { name: nasty },
    { actorUserId: ACTOR_ID, actorUsername: "master" }
  );
  assert.equal(result.name, nasty);
  assert.equal(tenants[SS_ID].name, nasty);
  const txn = sqlCalls.filter(function (call) {
    return isIdentitySql(call.text);
  });
  assert.equal(txn.length, 1);
  assert.equal(txn[0].values[5], nasty);
  assert.equal(txn[0].text.indexOf(nasty) < 0, true);
  assert.doesNotMatch(txn[0].text, /\$tenant_update\$/);
  assert.doesNotMatch(txn[0].text, /DROP TABLE/);
});

test("name-only save keeps the stored slug casing", async function () {
  resetStore();
  tenants[SS_ID].slug = "YB";
  tenants[SS_ID].company_tag = "yb";
  const result = await updateManagedTenantIdentity(
    SS_ID,
    { name: "YB Co", slug: "YB" },
    { actorUserId: ACTOR_ID, actorUsername: "master" }
  );
  assert.equal(result.name, "YB Co");
  assert.equal(result.slug, "YB");
  assert.equal(tenants[SS_ID].slug, "YB");
  const txn = sqlCalls.filter(function (call) {
    return isIdentitySql(call.text);
  });
  assert.equal(txn[0].values[1], false);
  assert.equal(txn[0].values[2], "YB");
});

test("tenant.update audit row binds IP and user agent", async function () {
  resetStore();
  const request = new Request("http://local.test/api/admin/tenants/" + SS_ID, {
    method: "PATCH",
    headers: {
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
      "user-agent": "TenantEditTest/1.0",
    },
  });
  await updateManagedTenantIdentity(
    SS_ID,
    { name: "Supply" },
    { actorUserId: ACTOR_ID, actorUsername: "master", request: request }
  );
  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].ip, "203.0.113.9");
  assert.equal(auditRows[0].userAgent, "TenantEditTest/1.0");
  const txn = sqlCalls.filter(function (call) {
    return isIdentitySql(call.text);
  });
  assert.equal(txn[0].values[9], "203.0.113.9");
  assert.equal(txn[0].values[10], "TenantEditTest/1.0");
});

test("save that does not change tag or slug does not overwrite a newer row value", async function () {
  resetStore();
  afterReadMutate = function () {
    tenants[SS_ID].slug = "supply";
    tenants[SS_ID].company_tag = "ssty";
    tenants[SS_ID].name = "Concurrent Co";
  };
  const result = await updateManagedTenantIdentity(
    SS_ID,
    { name: "Supply Solutions", slug: "ss", companyTag: "ss" },
    { actorUserId: ACTOR_ID, actorUsername: "master" }
  );
  assert.equal(result.name, "Concurrent Co");
  assert.equal(result.slug, "supply");
  assert.equal(result.company_tag, "ssty");
  assert.equal(tenants[SS_ID].name, "Concurrent Co");
  assert.equal(tenants[SS_ID].slug, "supply");
  assert.equal(tenants[SS_ID].company_tag, "ssty");
  const txn = sqlCalls.filter(function (call) {
    return isIdentitySql(call.text);
  });
  assert.equal(txn.length, 1);
  assert.equal(txn[0].values[1], false);
  assert.equal(txn[0].values[3], false);
  assert.equal(txn[0].values[11], false);
  assert.match(txn[0].text, /slug = CASE WHEN \$2::boolean THEN \$3::text ELSE t\.slug END/);
  assert.match(txn[0].text, /company_tag = CASE WHEN \$4::boolean THEN \$5::text ELSE t\.company_tag END/);
  assert.match(txn[0].text, /name = CASE WHEN \$12::boolean THEN \$6::text ELSE t\.name END/);
  assert.doesNotMatch(txn[0].text, /SET name = \$6::text,/);
});

function sqlPlaceholders(sql: string): number[] {
  const found = new Set<number>();
  const re = /\$(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) found.add(Number(m[1]));
  return Array.from(found).sort(function (a, b) {
    return a - b;
  });
}

function runAsPostgresTyped(text: string, values: unknown[]) {
  const used = sqlPlaceholders(text);
  const n = values.length;
  for (let i = 1; i <= n; i++) {
    if (used.indexOf(i) < 0) {
      const err = new Error("could not determine data type of parameter $" + i);
      (err as { code?: string }).code = "42P18";
      throw err;
    }
  }
  for (let i = 0; i < used.length; i++) {
    if (used[i] < 1 || used[i] > n) {
      const err = new Error("there is no parameter $" + used[i]);
      (err as { code?: string }).code = "42P02";
      throw err;
    }
  }
}

test("identity SQL references every bound $1..$n with no gaps or unused values", function () {
  const query = buildTenantIdentityUpdateQuery({
    tenantId: SS_ID,
    name: "Supply Solutions",
    slug: "ss",
    companyTag: "ss",
    slugChanging: false,
    tagChanging: false,
    nameChanging: true,
    actorUserId: ACTOR_ID,
    actorUsername: "master",
    ip: "203.0.113.9",
    userAgent: "TenantEditTest/1.0",
  });
  const n = query.values.length;
  const expected: number[] = [];
  for (let i = 1; i <= n; i++) expected.push(i);
  assert.deepEqual(sqlPlaceholders(query.text), expected);
  assert.equal(n, 12);
  assert.match(query.text, /\$10::text/);
  assert.match(query.text, /\$11::text/);
  assert.match(query.text, /\$12::boolean/);
  assert.doesNotMatch(query.text, /\$13\b/);
  runAsPostgresTyped(query.text, query.values);
});

test("an unreferenced bind fails with Postgres 42P18 before the statement runs", function () {
  const query = buildTenantIdentityUpdateQuery({
    tenantId: SS_ID,
    name: "Supply",
    slug: "ss",
    companyTag: "ss",
    slugChanging: false,
    tagChanging: false,
    nameChanging: true,
    actorUserId: ACTOR_ID,
    actorUsername: "master",
  });
  const gappedText = query.text
    .replace(/\$12::boolean/g, "$13::boolean")
    .replace(/\$11::text/g, "$12::text")
    .replace(/\$10::text/g, "$11::text");
  const gappedValues = query.values.slice();
  gappedValues.splice(9, 0, JSON.stringify({ name: "Supply", slug: "ss", companyTag: "ss" }));
  assert.equal(gappedValues.length, 13);
  assert.doesNotMatch(gappedText, /\$10\b/);
  assert.match(gappedText, /\$13::boolean/);
  assert.throws(
    function () {
      runAsPostgresTyped(gappedText, gappedValues);
    },
    function (err: unknown) {
      const rec = err && typeof err === "object" ? (err as { code?: string; message?: string }) : null;
      return rec != null && rec.code === "42P18" && String(rec.message).indexOf("$10") >= 0;
    }
  );
  runAsPostgresTyped(query.text, query.values);
});
