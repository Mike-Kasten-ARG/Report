import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const SCAN_ROOTS = ["app", "scripts"];
const CODE_RE = /\.(ts|tsx|js|mjs|sql)$/;
const SKIP_DIR = /(?:^|\/)(?:node_modules|\.git|\.next)$/;

/** App-owned tables may CREATE/ALTER. Warehouse NTE extracts may not. */
const NTE_DDL_RE =
  /\b(?:ALTER\s+TABLE|ADD\s+COLUMN|CREATE\s+TABLE|DROP\s+TABLE|TRUNCATE)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:public\.)?nte_[a-z0-9_]+/i;

function walk(dir: string, out: string[]) {
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    const full = join(dir, entries[i]);
    const rel = relative(ROOT, full).replace(/\\/g, "/");
    if (SKIP_DIR.test(rel)) continue;
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (CODE_RE.test(entries[i])) out.push(rel);
  }
}

function listCodeFiles() {
  const out: string[] = [];
  for (let i = 0; i < SCAN_ROOTS.length; i++) walk(join(ROOT, SCAN_ROOTS[i]), out);
  return out;
}

test("no WebAppData file ADD COLUMNs or ALTERs existing nte_* warehouse tables", function () {
  const files = listCodeFiles();
  assert.ok(files.length > 20, "expected to scan app/ and scripts/");
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    const src = readFileSync(join(ROOT, rel), "utf8");
    if (NTE_DDL_RE.test(src)) hits.push(rel);
  }
  assert.deepEqual(hits, [], "NTE_* must stay as imported; new app tables are fine");
});

test("runtime helper cannot execute warehouse DDL", function () {
  const src = readFileSync(join(ROOT, "app/lib/nteReadIndexes.ts"), "utf8");
  assert.equal(src.indexOf("ensureNteReadIndexes"), -1);
  assert.equal(src.indexOf("createNteReadIndexes"), -1);
  assert.equal(src.indexOf('from "./db"'), -1);
  assert.equal(src.indexOf("ADD COLUMN IF NOT EXISTS"), -1);
  assert.match(src, /NEVER ADD COLUMN/);
});

test("ensureSchema paths never ALTER warehouse / NTE tables", function () {
  const store = readFileSync(join(ROOT, "app/lib/collections/store.ts"), "utf8");
  const schema = readFileSync(join(ROOT, "app/lib/collections/promisesSchema.ts"), "utf8");
  assert.match(store, /export async function ensurePromisesSchema/);
  assert.doesNotMatch(store, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(schema, /ALTER TABLE public\.nte_/i);
  assert.equal(store.indexOf("ADD COLUMN IF NOT EXISTS"), -1);
});

test("inventory and ops SELECT Inform columns, not the trailing normalized aliases", function () {
  const inv = readFileSync(join(ROOT, "app/lib/inventoryLib.ts"), "utf8");
  const ops = readFileSync(join(ROOT, "app/lib/opsWarehouseCore.ts"), "utf8");
  assert.match(inv, /s\.prod_num/);
  assert.match(inv, /s\.whse_num/);
  assert.match(inv, /s\.oh/);
  assert.match(inv, /s\.avail/);
  assert.equal(inv.indexOf("item_number"), -1);
  assert.equal(inv.indexOf("qty_on_hand"), -1);
  assert.equal(inv.indexOf("qty_available"), -1);
  assert.equal(ops.indexOf("item_number"), -1);
  assert.equal(ops.indexOf("qty_on_hand"), -1);
});

test("Ask Mike blocks ALTER/CREATE against warehouse SQL", function () {
  const src = readFileSync(join(ROOT, "app/lib/askSql.ts"), "utf8");
  assert.match(src, /alter/);
  assert.match(src, /create/);
});
