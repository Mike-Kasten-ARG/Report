import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  TAG_KEYED_TABLES,
  TAG_KEYED_TABLE_NAMES,
  allTagFootprintProbeSql,
  existsLimit1Sql,
  isKnownTagKeyedTable,
  remapCompanyTag,
  remapSalesmanPairTag,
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
  // Inform aliases / fallback names — not separate warehouse tables
  "nte_contacts_master",
  "nte_customers",
]);

/** UUID-keyed (tenant_id uuid → tenants.id). Seed/SQL may JOIN tenants.company_tag. */
const IGNORE_UUID_KEYED = new Set(["crm_user_access", "crm_user_salesman"]);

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
  assert.match(probe, /SELECT EXISTS \(SELECT 1 FROM %s WHERE TRIM\(tenant_id::text\) = \$1 LIMIT 1\)/);
  assert.match(probe, /to_regclass\('public\.terms_csv'\)/);
  assert.match(probe, /to_regclass\('public\.y_b_gl_finrep'\)/);
  assert.match(probe, /to_regclass\('public\.import_health_snapshots'\)/);
  assert.doesNotMatch(probe, /INSERT |UPDATE |DELETE /i);
  const src = readFileSync(join(process.cwd(), "app/lib/tenants/tagKeyedTables.ts"), "utf8");
  assert.doesNotMatch(src, /INSERT INTO public\.nte_|UPDATE public\.nte_|DELETE FROM public\.nte_/i);
  assert.match(toRegclassSelectSql(), /to_regclass\('public\.crm_territories'\)/);
  assert.match(existsLimit1Sql(TAG_KEYED_TABLES[0]), /LIMIT 1/);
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

test("stale JWT tag remaps onto the live company tag for tokens", function () {
  const aliases = { ss: "sup" };
  assert.equal(remapCompanyTag("ss", aliases), "sup");
  assert.equal(remapCompanyTag("SS", aliases), "sup");
  assert.equal(remapCompanyTag("bf", aliases), "bf");
  assert.equal(remapSalesmanPairTag("ss:18", aliases), "sup:18");
  assert.equal(remapSalesmanPairTag("SS:18", aliases), "sup:18");
  assert.equal(remapSalesmanPairTag("bf:18", aliases), "bf:18");
  assert.equal(remapSalesmanPairTag("18", aliases), "18");
});
