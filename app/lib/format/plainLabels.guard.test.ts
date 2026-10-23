import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".next", "dist", "coverage"]);
const RAW_LABEL = /(?:^|[^\w])label:\s*["'][A-Z]{2,}(?:\.[A-Z0-9#]+)+["']/;

function walk(dir: string, out: string[]) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (let i = 0; i < entries.length; i++) {
    const name = entries[i];
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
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
    if (!st.isFile()) continue;
    if (name.indexOf(".test.") >= 0) continue;
    if (!/\.(ts|tsx)$/.test(name)) continue;
    out.push(full);
  }
}

test("customer UI does not ship raw dotted warehouse labels", function () {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  assert.ok(files.length > 20, "expected to scan app source");
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const rel = relative(ROOT, files[i]).replace(/\\/g, "/");
    const text = readFileSync(files[i], "utf8");
    if (text.indexOf("Sum of QTY") >= 0) hits.push(rel + " → Sum of QTY");
    if (rel.indexOf("app/operations-dash/") === 0 || rel === "app/components/OpsOverviewCharts.tsx") {
      if (/title=["'][^"']*YearMonth/.test(text)) hits.push(rel + " → YearMonth title");
      if (text.indexOf("Total Backorder Qty") >= 0) hits.push(rel + " → Total Backorder Qty");
      if (text.indexOf("Back Order Rate %") >= 0) hits.push(rel + " → Back Order Rate %");
    }
    if (
      rel.indexOf("app/operations-dash/") === 0 ||
      rel.indexOf("app/inventory-dash/") === 0 ||
      rel.indexOf("app/invoice-dash/") === 0
    ) {
      if (/function\s+fmtDate\s*\(/.test(text)) hits.push(rel + " → local fmtDate");
    }
    const lines = text.split(/\n/);
    for (let n = 0; n < lines.length; n++) {
      if (RAW_LABEL.test(lines[n])) hits.push(rel + ":" + (n + 1) + " → " + lines[n].trim());
    }
  }
  assert.deepEqual(hits, []);
});
