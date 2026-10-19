import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeUnmappedNteTags,
  normalizeCompanyTag,
  parseCreateTenantInput,
  deletedTenantNotice,
  parseDeletedTenantTag,
  parseUpdateTenantInput,
  slugFromCompanyTag,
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

test("parseUpdateTenantInput edits name, slug, and company tag", function () {
  assert.deepEqual(parseUpdateTenantInput({ name: "  MG Co  " }), { name: "MG Co" });
  assert.deepEqual(parseUpdateTenantInput({ slug: "YB" }), { slug: "yb" });
  assert.deepEqual(parseUpdateTenantInput({ companyTag: "MG" }), { companyTag: "mg" });
  assert.throws(function () {
    parseUpdateTenantInput({ name: "   " });
  }, /Name is required/);
  assert.throws(function () {
    parseUpdateTenantInput({ name: "x".repeat(81) });
  }, /80 characters/);
  assert.throws(function () {
    parseUpdateTenantInput({ slug: "MG!" });
  }, /letters, numbers/);
  assert.throws(function () {
    parseUpdateTenantInput({ companyTag: "mg!" });
  }, /letters, numbers/);
  assert.throws(function () {
    parseUpdateTenantInput({});
  }, /name, slug, or companyTag/);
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

test("deleted notice validates TAG_RE and escapes injection", function () {
  assert.equal(parseDeletedTenantTag("ss"), "ss");
  assert.equal(parseDeletedTenantTag("SS"), "ss");
  assert.equal(parseDeletedTenantTag("<script>"), null);
  assert.equal(parseDeletedTenantTag("ss!"), null);
  assert.equal(deletedTenantNotice("ss"), "Tenant ss deleted.");
});

test("write-setup error points at owner GRANT", function () {
  assert.equal(TENANTS_WRITE_GRANT_SQL.indexOf("GRANT SELECT, INSERT, UPDATE ON public.tenants") >= 0, true);
  const msg = tenantsWriteSetupError(new Error("permission denied for table tenants"));
  assert.equal(msg.indexOf("TODO(backend)") >= 0, true);
  assert.equal(msg.indexOf(TENANTS_WRITE_GRANT_SQL) >= 0, true);
});
