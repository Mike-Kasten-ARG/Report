import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runAskSelect } from "./askSql";
import { NO_RECEIPT_DATA_LOADED } from "./receiptFeed";

test("Ask SELECT on nte_po_receipts does not return COUNT 0 when this tenant has no rows", async function () {
  const calls: { sql: string; params?: unknown[] }[] = [];
  async function exec(sql: string, params?: unknown[]) {
    calls.push({ sql: sql, params: params });
    if (sql.indexOf("SELECT 1 FROM public.nte_po_receipts") >= 0) return [];
    return [{ n: 0, amt: 0 }];
  }
  const result = await runAskSelect(
    "SELECT COUNT(*)::int AS n, COALESCE(SUM(gui_extended), 0) AS amt FROM nte_po_receipts r",
    "yb",
    exec
  );
  assert.equal(result.feed_loaded, false);
  assert.deepEqual(result.rows, []);
  assert.match(String(result.note), new RegExp(NO_RECEIPT_DATA_LOADED));
  assert.match(String(result.note), /yb/);
  assert.match(String(result.note), /Do not answer 0/);
  assert.equal(result.receiptNote, result.note);
  assert.equal(result.receiptFeedLoaded, false);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /TRIM\(r\.tenant_id::text\) = ANY\(\$1::text\[\]\) LIMIT 1/);
  assert.deepEqual(calls[0].params, [["yb"]]);
});

test("Ask SELECT on nte_po_receipts runs when this tenant has rows", async function () {
  async function exec(sql: string) {
    if (sql.indexOf("SELECT 1 FROM public.nte_po_receipts") >= 0) return [{ "?column?": 1 }];
    return [{ n: 12, amt: 4400 }];
  }
  const result = await runAskSelect(
    "SELECT COUNT(*)::int AS n FROM nte_po_receipts r",
    "ws",
    exec
  );
  assert.equal(result.feed_loaded, true);
  assert.equal(result.receiptFeedLoaded, true);
  assert.deepEqual(result.rows, [{ n: 12, amt: 4400 }]);
  assert.equal(result.note, undefined);
  assert.equal(result.receiptNote, undefined);
});

function collectTsFiles(dir: string, out: string[]) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectTsFiles(full, out);
    else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

test("runAskSelect is not wired into a live Ask or API path", function () {
  const liveRoots = [
    join(process.cwd(), "app/api"),
    join(process.cwd(), "app/lib/ask"),
  ];
  const liveFiles = [
    join(process.cwd(), "app/lib/askTools.ts"),
    join(process.cwd(), "app/lib/ask/run.ts"),
  ];
  for (let i = 0; i < liveRoots.length; i++) collectTsFiles(liveRoots[i], liveFiles);
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < liveFiles.length; i++) {
    const file = liveFiles[i];
    if (seen[file]) continue;
    seen[file] = true;
    const src = readFileSync(file, "utf8");
    assert.equal(src.indexOf("runAskSelect"), -1, file);
    assert.equal(src.indexOf("from \"./askSql\""), -1, file);
    assert.equal(src.indexOf("from \"../askSql\""), -1, file);
    assert.equal(src.indexOf("from \"../../lib/askSql\""), -1, file);
  }
  const helper = readFileSync(join(process.cwd(), "app/lib/askSql.ts"), "utf8");
  assert.match(helper, /export async function runAskSelect/);
  assert.match(helper, /TRIM\(r\.tenant_id::text\) = ANY\(\$1::text\[\]\) LIMIT 1/);
});
