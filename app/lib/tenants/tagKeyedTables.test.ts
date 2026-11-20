import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  TAG_KEYED_SCHEMA_COLUMNS,
  TAG_KEYED_SCHEMA_DISCOVERY_SQL,
  TAG_KEYED_SCHEMA_EXTRAS,
  TAG_KEYED_TABLES,
  TAG_KEYED_TABLE_NAMES,
  allTagFootprintProbeSql,
  countTagRowsSql,
  isKnownTagKeyedTable,
  tagKeyedGapsFromSchema,
  toRegclassSelectSql,
} from "./tagKeyedTables";

const ROOTS = ["app", "scripts"];
const SKIP = new Set(["node_modules", ".next"]);

const IGNORE_NTE = new Set([
  "nte_customer_id",
  "nte_contact_id",
  "nte_sync",
  "nte_load",
  "nte_invoice",
  "nte_invoice_",
  "nte_so_",
  "nte_po_",
  "nte_po_receipt",
  "nte_quotes",
  "nte_inventory",
  "nte_accounting",
  "nte_gl_",
  "nte_contacts_master",
  "nte_customers",
]);

/** UUID-keyed (tenant_id uuid → tenants.id). Not company-tag keyed. */
const IGNORE_UUID_KEYED = new Set([
  "crm_user_access",
  "crm_user_salesman",
  "crm_opportunities",
  "crm_quotes",
  "crm_audit_events",
  "crm_prospects",
  "crm_geo_cache",
  "crm_activities",
  "nte_customer",
  "nte_contacts",
  "nte_product",
  "collection_assignments",
  "collection_assignment_history",
  "collection_promises",
  "collection_notes",
  "collection_exceptions",
  "collection_task_follow_ups",
  "collection_customer_logos",
  "collection_letterhead_settings",
  "collection_letter_types",
]);

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i++) {
    if (SKIP.has(entries[i])) continue;
    const full = join(dir, entries[i]);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (st.isFile() && /\.(ts|tsx|js|mjs|sql)$/.test(entries[i]) && !entries[i].endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function looksLikeTableIdent(name: string): boolean {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) return false;
  if (name.indexOf("_") < 0) return false;
  if (name.endsWith("_")) return false;
  if (/_id$/.test(name)) return false;
  if (IGNORE_NTE.has(name)) return false;
  if (IGNORE_UUID_KEYED.has(name)) return false;
  return true;
}

test("tag-keyed list has unique tables and NTE probes never write", function () {
  const seen: Record<string, boolean> = {};
  let nte = 0;
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    const row = TAG_KEYED_TABLES[i];
    assert.equal(!!seen[row.table], false, "duplicate table " + row.table);
    seen[row.table] = true;
    if (row.category === "nte") {
      nte += 1;
      assert.equal(row.keyColumn, "tenant_id");
    }
  }
  assert.ok(nte >= 21, "expected the warehouse NTE set, got " + nte);
  const probe = allTagFootprintProbeSql();
  assert.match(probe, /to_regclass\('public\.nte_invoice_h'\)/);
  assert.match(probe, /SELECT COUNT\(\*\)::bigint FROM %s WHERE TRIM\(tenant_id::text\) = \$1/);
  assert.match(probe, /to_regclass\('public\.terms_csv'\)/);
  assert.match(probe, /to_regclass\('public\.y_b_gl_finrep'\)/);
  assert.match(probe, /to_regclass\('public\.import_health_snapshots'\)/);
  assert.match(probe, /to_regclass\('public\.nte_inventory_transfers'\)/);
  assert.match(probe, /to_regclass\('public\.nte_po_links'\)/);
  assert.match(probe, /to_regclass\('public\.nte_terms'\)/);
  assert.match(probe, /TAG_LOOKUP_FAILED/);
  assert.doesNotMatch(probe, /INSERT |UPDATE |DELETE /i);
  const src = readFileSync(join(process.cwd(), "app/lib/tenants/tagKeyedTables.ts"), "utf8");
  assert.doesNotMatch(src, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
  assert.match(toRegclassSelectSql(), /to_regclass\('public\.crm_territories'\)/);
  assert.match(countTagRowsSql(TAG_KEYED_TABLES[0]), /COUNT\(\*\)::int AS n/);
  const terms = TAG_KEYED_TABLES.filter(function (row) {
    return row.table === "terms_csv";
  })[0];
  const finrep = TAG_KEYED_TABLES.filter(function (row) {
    return row.table === "y_b_gl_finrep";
  })[0];
  assert.equal(terms.keyColumn, "tenant_id");
  assert.equal(finrep.keyColumn, "tenant_id");
  assert.match(countTagRowsSql(terms), /TRIM\(tenant_id::text\) = \$1/);
  assert.match(countTagRowsSql(finrep), /TRIM\(tenant_id::text\) = \$1/);
});

test("information_schema snapshot of company-tag-like columns is fully covered", function () {
  assert.match(TAG_KEYED_SCHEMA_DISCOVERY_SQL, /information_schema\.columns/);
  assert.match(TAG_KEYED_SCHEMA_DISCOVERY_SQL, /information_schema\.tables/);
  assert.match(TAG_KEYED_SCHEMA_DISCOVERY_SQL, /company_tag/);
  assert.match(TAG_KEYED_SCHEMA_DISCOVERY_SQL, /tenant_id/);
  const gaps = tagKeyedGapsFromSchema(TAG_KEYED_SCHEMA_COLUMNS);
  assert.deepEqual(gaps, [], gaps.join("\n"));
  const extraOk: Record<string, boolean> = {};
  for (let i = 0; i < TAG_KEYED_SCHEMA_EXTRAS.length; i++) extraOk[TAG_KEYED_SCHEMA_EXTRAS[i]] = true;
  const snapshot: Record<string, string> = {};
  for (let i = 0; i < TAG_KEYED_SCHEMA_COLUMNS.length; i++) {
    snapshot[TAG_KEYED_SCHEMA_COLUMNS[i].table_name] = TAG_KEYED_SCHEMA_COLUMNS[i].column_name;
  }
  const uncovered: string[] = [];
  for (let i = 0; i < TAG_KEYED_TABLES.length; i++) {
    const row = TAG_KEYED_TABLES[i];
    if (extraOk[row.table]) continue;
    if (!snapshot[row.table]) {
      uncovered.push(row.table + " not in TAG_KEYED_SCHEMA_COLUMNS");
      continue;
    }
    if (snapshot[row.table] !== row.keyColumn) {
      uncovered.push(row.table + " snapshot " + snapshot[row.table] + " vs " + row.keyColumn);
    }
  }
  assert.deepEqual(uncovered, [], uncovered.join("\n"));
  assert.ok(TAG_KEYED_TABLE_NAMES.indexOf("nte_inventory_transfers") >= 0);
  assert.ok(TAG_KEYED_TABLE_NAMES.indexOf("nte_po_links") >= 0);
  assert.ok(TAG_KEYED_TABLE_NAMES.indexOf("nte_terms") >= 0);
  const missingFromList = tagKeyedGapsFromSchema(
    TAG_KEYED_SCHEMA_COLUMNS.concat([{ table_name: "nte_brand_new_tag_table", column_name: "tenant_id" }])
  );
  assert.ok(missingFromList.length >= 1, "completeness helper must fail when a schema table is missing");
});

test("FAILS if a tag-keyed table or query exists in code/schema but is missing from the list", function () {
  const root = process.cwd();
  const files: string[] = [];
  for (let i = 0; i < ROOTS.length; i++) walk(join(root, ROOTS[i]), files);

  const found: Record<string, string> = {};
  const nteRe = /\b(?:public\.)?(nte_[a-z0-9_]+)\b/g;
  const createRe =
    /CREATE TABLE(?: IF NOT EXISTS)?\s+(?:public\.)?([a-z0-9_]+)\s*\(([\s\S]*?)\)/gi;
  const companyTagQueryRe =
    /(?:FROM|JOIN|UPDATE|INTO)\s+(?:public\.)?([a-z0-9_]+)[\s\S]{0,240}(?:TRIM\s*\(\s*(?:[a-z0-9_.]+)?company_tag|company_tag\s*=)/gi;
  const tenantIdTextRe =
    /(?:FROM|JOIN)\s+(?:public\.)?((?:crm_|collection_|nte_)[a-z0-9_]+)[\s\S]{0,200}TRIM\s*\(\s*(?:[a-z0-9_.]+)?tenant_id/gi;

  function add(table: string, why: string) {
    const name = String(table || "").toLowerCase();
    if (!looksLikeTableIdent(name)) return;
    if (name === "tenants") return;
    if (!found[name]) found[name] = why;
  }

  for (let i = 0; i < files.length; i++) {
    const rel = relative(root, files[i]).split("\\").join("/");
    const src = readFileSync(files[i], "utf8");
    let match: RegExpExecArray | null;
    nteRe.lastIndex = 0;
    while ((match = nteRe.exec(src))) {
      const name = match[1].toLowerCase();
      if (name === "nte_customer_id") continue;
      if (/_idx$|_sql$|_col$|_pred$|_filter$|_tenant$/.test(name)) continue;
      add(name, rel);
    }
    createRe.lastIndex = 0;
    while ((match = createRe.exec(src))) {
      const table = match[1].toLowerCase();
      const body = match[2] || "";
      if (/company_tag\s+text/i.test(body) && table !== "tenants") add(table, rel + " CREATE company_tag");
      if (
        /tenant_id\s+text/i.test(body) &&
        (table.indexOf("crm_") === 0 || table.indexOf("nte_") === 0)
      ) {
        add(table, rel + " CREATE tenant_id text");
      }
    }
    companyTagQueryRe.lastIndex = 0;
    while ((match = companyTagQueryRe.exec(src))) add(match[1], rel + " company_tag query");
    tenantIdTextRe.lastIndex = 0;
    while ((match = tenantIdTextRe.exec(src))) add(match[1], rel + " TRIM(tenant_id)");
  }

  const missing: string[] = [];
  const names = Object.keys(found).sort();
  for (let i = 0; i < names.length; i++) {
    const table = names[i];
    if (isKnownTagKeyedTable(table)) continue;
    if (table.indexOf("nte_") === 0 || table.indexOf("crm_") === 0 || table.indexOf("collection_") === 0) {
      missing.push(table + " (" + found[table] + ")");
    }
    if (table === "terms_csv" || table === "y_b_gl_finrep" || table === "import_health_snapshots") {
      missing.push(table + " (" + found[table] + ")");
    }
  }

  assert.deepEqual(
    missing,
    [],
    "tag-keyed table/query missing from TAG_KEYED_TABLES:\n" + missing.join("\n")
  );
  assert.ok(TAG_KEYED_TABLE_NAMES.indexOf("terms_csv") >= 0);
  assert.ok(TAG_KEYED_TABLE_NAMES.indexOf("y_b_gl_finrep") >= 0);
});
