import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app", "scripts"];
const SKIP = new Set(["node_modules", ".next"]);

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

const ALLOW_UNFILTERED = new Set([
  // Historical audit labels keep the deleted tenant name.
  "app/lib/audit/list.ts",
  // Unique company_tag occupancy, including soft-deleted rows.
  "app/lib/auth/tenantStore.ts",
  // Unique tag/slug occupancy, including soft-deleted rows.
  "app/lib/auth/tenantUpdate.ts",
  // In-memory mock — production listArTenants filters deleted_at.
  "app/lib/mcubedAr/testHarness.ts",
]);

function tenantSelects(src: string): string[] {
  const templates: string[] = [];
  const re = /(?:sql|run)`([\s\S]*?)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src))) templates.push(match[1]);
  if (!templates.length && /FROM\s+public\.tenants|JOIN\s+public\.tenants/i.test(src)) {
    templates.push(src);
  }
  const out: string[] = [];
  for (let i = 0; i < templates.length; i++) {
    const tpl = templates[i];
    if (!/FROM\s+public\.tenants|JOIN\s+public\.tenants/i.test(tpl)) continue;
    if (/INSERT INTO public\.tenants/i.test(tpl)) continue;
    if (/UPDATE public\.tenants/i.test(tpl)) continue;
    if (/ALTER TABLE public\.tenants/i.test(tpl)) continue;
    if (/GRANT .+ ON public\.tenants/i.test(tpl) && !/SELECT .+\sFROM\s+public\.tenants/i.test(tpl)) continue;
    out.push(tpl);
  }
  return out;
}

test("tenant list/scope queries filter deleted_at IS NULL", function () {
  const root = process.cwd();
  const files: string[] = [];
  for (let i = 0; i < ROOTS.length; i++) walk(join(root, ROOTS[i]), files);
  const missing: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relative(root, files[i]).split("\\").join("/");
    if (ALLOW_UNFILTERED.has(rel)) continue;
    const src = readFileSync(files[i], "utf8");
    const selects = tenantSelects(src);
    for (let t = 0; t < selects.length; t++) {
      if (!/deleted_at IS NULL/i.test(selects[t])) {
        missing.push(rel + " query " + (t + 1));
      }
    }
  }
  // tenantStore mapped-tag occupancy query is allowed without the filter.
  const store = readFileSync(join(root, "app/lib/auth/tenantStore.ts"), "utf8");
  assert.match(store, /WHERE deleted_at IS NULL/);
  assert.match(store, /listMappedCompanyTags/);
  assert.deepEqual(missing, [], "tenant queries missing deleted_at IS NULL:\n" + missing.join("\n"));
});
