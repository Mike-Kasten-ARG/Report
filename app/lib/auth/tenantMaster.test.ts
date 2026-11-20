import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeUnmappedNteTags,
  normalizeCompanyTag,
  parseCreateTenantInput,
  parseSlugInput,
  parseUpdateTenantInput,
  slugFromCompanyTag,
  slugUnchanged,
  TENANT_IDENTITY_REQUIRED,
  TENANTS_WRITE_GRANT_SQL,
  tenantsWriteSetupError,
} from "./tenantMaster";

test("company tag strips tabs/spaces and lowercases to match nte tenant_id", function () {
  assert.equal(normalizeCompanyTag("mg\t"), "mg");
  assert.equal(normalizeCompanyTag(" MG "), "mg");
  assert.equal(normalizeCompanyTag("Yb"), "yb");
  assert.equal(slugFromCompanyTag("MG"), "mg");
});

test("parseCreateTenantInput requires a compact company tag and fills name/slug", function () {
  const parsed = parseCreateTenantInput({ companyTag: "mg\t", name: "  MG Co  " });
  assert.deepEqual(parsed, { name: "MG Co", companyTag: "mg", slug: "mg" });
  assert.equal(parseCreateTenantInput({ companyTag: "acme" }).name, "ACME");
  assert.equal(parseCreateTenantInput({ companyTag: "mg", slug: "MG-2" }).slug, "mg-2");
  assert.throws(function () {
    parseCreateTenantInput({ companyTag: "" });
  }, /Company tag is required/);
  assert.equal(parseCreateTenantInput({ companyTag: "m g" }).companyTag, "mg");
  assert.throws(function () {
    parseCreateTenantInput({ companyTag: "mg!" });
  }, /letters, numbers/);
});

test("parseUpdateTenantInput normalizes name, slug, and company tag", function () {
  assert.deepEqual(parseUpdateTenantInput({ name: "  MG Co  " }), { name: "MG Co" });
  assert.deepEqual(parseUpdateTenantInput({ slug: "SUP" }), { slug: "sup" });
  assert.deepEqual(parseUpdateTenantInput({ companyTag: "YB" }), { companyTag: "yb" });
  assert.equal(parseSlugInput(" MG-2 "), "mg-2");
  assert.throws(function () {
    parseSlugInput("yb 2");
  }, /Slug cannot contain spaces/);
  assert.throws(function () {
    parseUpdateTenantInput({ slug: "yb 2" });
  }, /Slug cannot contain spaces/);
  assert.throws(function () {
    parseUpdateTenantInput({ name: "   " });
  }, /Name is required/);
  assert.throws(function () {
    parseUpdateTenantInput({ name: "x".repeat(81) });
  }, /80 characters/);
  assert.throws(function () {
    parseUpdateTenantInput({ slug: "nope!" });
  }, /Slug must be 1–32/);
  assert.throws(function () {
    parseUpdateTenantInput({});
  }, new RegExp(TENANT_IDENTITY_REQUIRED));
  assert.equal(slugUnchanged("YB", "YB"), true);
  assert.equal(slugUnchanged(" YB ", "YB"), true);
  assert.equal(slugUnchanged("yb", "YB"), false);
});

test("unmapped NTE tags ignore tags already on public.tenants", function () {
  const out = mergeUnmappedNteTags(
    ["yb"],
    [
      { table: "nte_gl_group", tag: "yb", rows: 69 },
      { table: "nte_gl_group", tag: "mg\t", rows: 1 },
      { table: "nte_gl_group", tag: "mg", rows: 1 },
      { table: "nte_glb", tag: "yb", rows: 941 },
    ]
  );
  assert.deepEqual(out, [{ companyTag: "mg", rows: 2, tables: ["nte_gl_group"] }]);
});

test("write-setup error points at owner GRANT", function () {
  assert.equal(TENANTS_WRITE_GRANT_SQL.indexOf("GRANT SELECT, INSERT, UPDATE ON public.tenants") >= 0, true);
  const msg = tenantsWriteSetupError(new Error("permission denied for table tenants"));
  assert.equal(msg.indexOf("TODO(backend)") >= 0, true);
  assert.equal(msg.indexOf(TENANTS_WRITE_GRANT_SQL) >= 0, true);
});
