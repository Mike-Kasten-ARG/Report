import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const FORBIDDEN = [
  /TODO\(backend\)/i,
  /nte_invoice_h/i,
  /nte_invoice_d/i,
  /nte_so_h/i,
  /nte_po_h/i,
  /nte_po_d/i,
  /nte_po_receipts/i,
  /NTE_INVENTORY/i,
  /Power BI/i,
  /WRITER\.NAME/,
  /YEARMONTH/,
  /OVERALL\.RANK/,
  /LINE\.EXT/,
  /LINE\.NET\.GP/,
  /QTY\.SHP/,
  /PROD#/,
];

function shouldScan(rel: string): boolean {
  if (rel.indexOf(".test.") >= 0) return false;
  if (rel.indexOf("app/admin/") === 0) return false;
  if (rel.indexOf("app/master-settings/") === 0) return false;
  if (rel.indexOf("app/lib/help/") === 0 && rel.endsWith(".ts")) return true;
  return rel.endsWith(".tsx");
}

function walk(dir: string, out: string[]) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      if (shouldScan(rel)) out.push(rel);
    }
  }
}

test("customer-facing source does not mention backend tables, TODO notes, or raw field keys", function () {
  const files: string[] = [];
  walk(path.join(ROOT, "app"), files);
  assert.ok(files.length > 20, "expected to scan customer-facing files");
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const text = fs.readFileSync(path.join(ROOT, files[i]), "utf8");
    for (let j = 0; j < FORBIDDEN.length; j++) {
      if (FORBIDDEN[j].test(text)) hits.push(files[i] + " → " + FORBIDDEN[j]);
    }
  }
  assert.deepEqual(hits, []);
});
