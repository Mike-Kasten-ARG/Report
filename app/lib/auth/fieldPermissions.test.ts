import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  FIELD_PERMISSIONS_NOT_PROVISIONED,
  SELF_USER_WRITE_ERROR,
  VIEW_COST_MARGIN_FIELD,
  clearFlag,
  isFieldPermissionsNotProvisioned,
  load,
  parseAllowedFields,
  selfUserWriteError,
  setFlag,
} from "./fieldPermissions";
import { pgErr, pgliteServiceDb, T1, USER_A, USER_B } from "../service/testHarness";

test("selfUserWriteError is 403 copy when actor equals target", function () {
  assert.equal(selfUserWriteError("aaa", "aaa"), SELF_USER_WRITE_ERROR);
  assert.equal(selfUserWriteError("aaa", "bbb"), null);
  assert.equal(selfUserWriteError("", "aaa"), null);
});

test("fieldPermissions SQL matches tabPermissions grant pattern and has rollback", function () {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
  function read(rel: string) {
    return readFileSync(join(root, rel), "utf8");
  }
  const sql = read("app/lib/auth/fieldPermissions.sql");
  const tabs = read("app/lib/auth/tabPermissions.sql");
  const rollback = read("app/lib/auth/fieldPermissions.rollback.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.membership_field_permissions/);
  assert.match(sql, /user_id uuid NOT NULL REFERENCES public\.users\(id\) ON DELETE CASCADE/);
  assert.match(sql, /tenant_id uuid NOT NULL REFERENCES public\.tenants\(id\) ON DELETE CASCADE/);
  assert.match(sql, /allowed_fields jsonb NOT NULL DEFAULT '\{\}'::jsonb/);
  assert.match(sql, /PRIMARY KEY \(user_id, tenant_id\)/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.membership_field_permissions TO authenticator/);
  assert.match(tabs, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.membership_tab_permissions TO authenticator/);
  assert.match(rollback, /REVOKE SELECT, INSERT, UPDATE, DELETE ON public\.membership_field_permissions FROM authenticator/);
  assert.match(rollback, /DROP TABLE IF EXISTS public\.membership_field_permissions/);
  assert.doesNotMatch(read("app/lib/auth/fieldPermissions.ts"), /CREATE TABLE IF NOT EXISTS/i);
});

test("42P01 load returns {}; setFlag/clearFlag throw not provisioned", async function () {
  const missing = pgErr("42P01", 'relation "membership_field_permissions" does not exist');
  const sql = async function () {
    throw missing;
  };
  assert.deepEqual(await load(sql, USER_A, T1), {});
  await assert.rejects(
    function () {
      return setFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD, true);
    },
    function (e: unknown) {
      assert.equal(isFieldPermissionsNotProvisioned(e), true);
      assert.equal((e as { message: string }).message, FIELD_PERMISSIONS_NOT_PROVISIONED);
      return true;
    }
  );
  await assert.rejects(function () {
    return clearFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD);
  }, isFieldPermissionsNotProvisioned);
});

test("PGlite upsert is one row per user/tenant and reset removes the key", async function () {
  const { db, sql } = await pgliteServiceDb();
  await setFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD, true);
  await setFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD, false);
  await setFlag(sql, USER_A, T1, "other", true);
  await setFlag(sql, USER_B, T1, VIEW_COST_MARGIN_FIELD, true);
  const a = await load(sql, USER_A, T1);
  assert.equal(a[VIEW_COST_MARGIN_FIELD], false);
  assert.equal(a.other, true);
  const count = await sql(
    "SELECT count(*)::int AS n FROM public.membership_field_permissions WHERE tenant_id = $1::uuid",
    [T1]
  );
  assert.equal(count[0].n, 2);
  await clearFlag(sql, USER_A, T1, VIEW_COST_MARGIN_FIELD);
  const after = await load(sql, USER_A, T1);
  assert.equal(Object.prototype.hasOwnProperty.call(after, VIEW_COST_MARGIN_FIELD), false);
  assert.equal(after.other, true);
  assert.deepEqual(parseAllowedFields(after), after);
  await db.close();
});
