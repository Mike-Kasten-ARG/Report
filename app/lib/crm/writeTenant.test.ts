import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveCrmTenantId } from "./accountsModel";
import { compareTenantTagThenId } from "../tenantScopeConstants";

function walk(dir: string, out: string[]) {
  const entries = readdirSync(dir);
  for (let i = 0; i < entries.length; i++) {
    const full = join(dir, entries[i]);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (entries[i] === "route.ts") out.push(full);
  }
  return out;
}

test("CRM writes keep the explicit JWT/session tenant and never fall back to tag-first primary", function () {
  const auth = readFileSync(join(process.cwd(), "app/lib/crm/accountsAuth.ts"), "utf8");
  assert.match(auth, /crmAccountsTenantId/);
  assert.match(auth, /user && user\.tenantId/);
  assert.doesNotMatch(auth, /primaryMembership/);
  assert.doesNotMatch(auth, /tenant-scope/);
  assert.doesNotMatch(auth, /scope\.primary/);

  const yb = { tenantId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", tenantName: "Hermes Supply", tenantCompanyTag: "yb" };
  const sup = { tenantId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", tenantName: "Supply Solutions SS", tenantCompanyTag: "sup" };
  const primary =
    compareTenantTagThenId({ tag: yb.tenantCompanyTag, id: yb.tenantId }, { tag: sup.tenantCompanyTag, id: sup.tenantId }) < 0
      ? yb
      : sup;
  assert.equal(primary.tenantId, sup.tenantId);
  assert.equal(resolveCrmTenantId({ tenantId: yb.tenantId }), yb.tenantId);
  assert.notEqual(resolveCrmTenantId({ tenantId: yb.tenantId }), primary.tenantId);

  const files: string[] = [];
  walk(join(process.cwd(), "app/api/crm"), files);
  const writes: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    if (!/\bexport async function (POST|PATCH|PUT|DELETE)\b/.test(src)) continue;
    writes.push(files[i]);
    assert.match(src, /gated\.tenantId|crmAccountsTenantId/, files[i] + " write must use explicit CRM tenant");
    assert.doesNotMatch(src, /primaryMembership/, files[i]);
    assert.doesNotMatch(src, /scope\.primary/, files[i]);
  }
  assert.ok(writes.length > 0, "expected CRM write routes");
});
