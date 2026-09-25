import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  DEMO_CRM_BOOK_ROLE,
  DEMO_CRM_BOOK_SLSMAN,
  DEMO_DEFAULT_TENANT_TAG,
  DEMO_EXPLORE_PRODUCTS,
  DEMO_FORCE_DEMO_COLUMN,
  DEMO_FORCE_DEMO_FIELD,
  DEMO_LOGIN_USERNAME,
  DEMO_MEMBERSHIP_ROLE,
} from "./demoLogin";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("locked demo login constants use forceDemo and explore perms", function () {
  assert.equal(DEMO_LOGIN_USERNAME, "Demo");
  assert.equal(DEMO_FORCE_DEMO_FIELD, "forceDemo");
  assert.equal(DEMO_FORCE_DEMO_COLUMN, "force_demo");
  assert.equal(DEMO_MEMBERSHIP_ROLE, "readonly");
  assert.deepEqual(DEMO_EXPLORE_PRODUCTS.slice(), ["bi", "crm", "collections"]);
  assert.equal(DEMO_CRM_BOOK_ROLE, "manager");
  assert.equal(DEMO_CRM_BOOK_SLSMAN, "*");
  assert.equal(DEMO_DEFAULT_TENANT_TAG, "yb");
});

test("seed script sets forceDemo and the locked Demo password without NTE ALTER", function () {
  const seed = read("scripts/seed-demo-login.mjs");
  assert.match(seed, /forceDemo/);
  assert.match(seed, /force_demo/);
  assert.match(seed, /AskMike123/);
  assert.match(seed, /DEMO_PASSWORD/);
  assert.match(seed, /Username: Demo/);
  assert.match(seed, /is_master = FALSE/);
  assert.match(seed, /readonly/);
  assert.match(seed, /crm_user_salesman/);
  assert.match(seed, /crm_user_access/);
  assert.doesNotMatch(seed, /tenant_product_access/);
  assert.doesNotMatch(seed, /\bis_demo\b/);
  assert.doesNotMatch(seed, /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i);
  const sql = read("scripts/seed-demo-user.sql");
  assert.match(sql, /AskMike123/);
  assert.match(sql, /force_demo/);
  assert.match(sql, /'Demo'/);
  assert.match(sql, /readonly/);
  assert.match(sql, /crm_user_access/);
  assert.doesNotMatch(sql, /\bis_demo\b/);
  assert.doesNotMatch(sql, /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?nte_/i);
});

test("internal rotate README is ops-only and is the password handoff", function () {
  const readme = read("scripts/README-demo-login.md");
  assert.match(readme, /Internal/i);
  assert.match(readme, /forceDemo/);
  assert.match(readme, /AskMike123/);
  assert.match(readme, /DEMO_PASSWORD/);
  assert.match(readme, /Do \*\*not\*\* copy/);
  assert.match(readme, /askmike\.tools/);
  assert.doesNotMatch(readme, /\bis_demo\b/);
});

test("public legal drafts do not carry the demo password", function () {
  const legal = [
    "content/legal/privacy.md",
    "content/legal/terms.md",
    "content/legal/subprocessors.md",
    "content/legal/ai-data.md",
    "content/legal/ai-data-processing-one-pager.md",
    "content/legal/security.md",
    "content/legal/security-questionnaire-pack.md",
    "content/legal/dpa.md",
    "content/legal/msa.md",
  ];
  for (let i = 0; i < legal.length; i++) {
    const src = read(legal[i]);
    assert.doesNotMatch(src, /AskMike123/);
    assert.doesNotMatch(src, /DEMO_PASSWORD/);
    assert.doesNotMatch(src, /forceDemo/);
  }
});
