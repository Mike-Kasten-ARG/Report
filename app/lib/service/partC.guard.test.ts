import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();

const OWNED_ROOTS = [
  "app/lib/service/jobsModel.ts",
  "app/lib/service/jobsStore.ts",
  "app/lib/service/jobsClient.ts",
  "app/lib/service/dispatch.ts",
  "app/api/service/jobs",
  "app/api/service/dispatch",
  "app/components/service/jobs",
  "app/components/service/dispatch",
  "app/components/service/NewJobModal.tsx",
  "app/service/jobs",
  "app/service/dispatch",
  "app/service/my-day",
];

function walk(dir: string, out: string[]) {
  let st;
  try {
    st = statSync(dir);
  } catch {
    return;
  }
  if (st.isFile()) {
    if (/\.(ts|tsx|css)$/.test(dir) && dir.indexOf(".test.") < 0) out.push(dir);
    return;
  }
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] === "node_modules" || entries[i] === ".next") continue;
    walk(join(dir, entries[i]), out);
  }
}

function ownedFiles(): string[] {
  const out: string[] = [];
  for (let i = 0; i < OWNED_ROOTS.length; i++) walk(join(ROOT, OWNED_ROOTS[i]), out);
  return out;
}

test("Part C source has no CRM URL, nte_, ALTER, or CREATE TABLE", function () {
  const files = ownedFiles();
  assert.ok(files.length > 10, "expected Part C files");
  for (let i = 0; i < files.length; i++) {
    const rel = relative(ROOT, files[i]).replace(/\\/g, "/");
    const src = readFileSync(files[i], "utf8");
    assert.doesNotMatch(src, /CRM_DATABASE_URL/, rel);
    assert.doesNotMatch(src, /\bnte_/i, rel);
    assert.doesNotMatch(src, /\bNTE_/, rel);
    assert.doesNotMatch(src, /\bALTER TABLE\b/i, rel);
    assert.doesNotMatch(src, /\bCREATE TABLE\b/i, rel);
  }
});

test("jobsStore SQL that names service_ tables also names tenant_id", function () {
  const src = readFileSync(join(ROOT, "app/lib/service/jobsStore.ts"), "utf8");
  const re = /public\.service_[a-z_]+/g;
  let m: RegExpExecArray | null;
  let hits = 0;
  while ((m = re.exec(src))) {
    hits += 1;
    const window = src.slice(Math.max(0, m.index - 200), Math.min(src.length, m.index + 700));
    assert.ok(
      /tenant_id|serviceTenantSql/.test(window),
      "SQL missing tenant_id near " + m[0] + ": " + window.replace(/\s+/g, " ").slice(0, 160)
    );
  }
  assert.ok(hits > 10, "expected service_ table mentions");
});

test("no var() in SVG fill/stroke attributes in Part C tsx", function () {
  const files = ownedFiles().filter(function (f) {
    return f.endsWith(".tsx");
  });
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    assert.doesNotMatch(src, /fill="var\(/, relative(ROOT, files[i]));
    assert.doesNotMatch(src, /stroke="var\(/, relative(ROOT, files[i]));
  }
});

test("every Part C API route calls requireServiceTenant before store and returns demoJson", function () {
  const files: string[] = [];
  walk(join(ROOT, "app/api/service/jobs"), files);
  walk(join(ROOT, "app/api/service/dispatch"), files);
  const routes = files.filter(function (f) {
    return f.endsWith("route.ts") && f.indexOf(".test.") < 0;
  });
  assert.ok(routes.length >= 6, "expected job/dispatch routes");
  for (let i = 0; i < routes.length; i++) {
    const src = readFileSync(routes[i], "utf8");
    const rel = relative(ROOT, routes[i]).replace(/\\/g, "/");
    assert.match(src, /requireServiceTenant/, rel);
    assert.match(src, /demoJson/, rel);
    const authAt = src.indexOf("requireServiceTenant");
    const storeAt = src.search(/\b(listJobs|createJob|getJobDetail|updateJob|setJobStatus|assignJob|listJobEvents|loadBoard|loadMyDay|loadFormOptions)\b/);
    if (storeAt >= 0) assert.ok(authAt >= 0 && authAt < storeAt, rel + " must auth before store");
  }
});
