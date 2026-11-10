import assert from "node:assert/strict";
import { test } from "node:test";
import { TenantAuthError } from "./auth/sessionTenant";
import { EMPTY_TENANT_SCOPE } from "./tenant-scope";
import {
  TENANT_SCOPE_MISMATCH,
  resolveNteTags,
  resolveScopedTenantTags,
  scopeTagOpts,
  withScopedTenantTags,
} from "./tenantScopeQuery";

test("resolveScopedTenantTags: combined membership tags, never unscoped", function () {
  assert.deepEqual(
    resolveScopedTenantTags({
      companyTag: null,
      tenantScope: { tenantTags: ["bf", "cpg"] },
    }),
    ["bf", "cpg"]
  );
  assert.deepEqual(
    resolveScopedTenantTags({
      companyTag: "all",
      tenantTags: ["bf", "cpg"],
    }),
    ["bf", "cpg"]
  );
});

test("resolveScopedTenantTags: selected tag narrows; out-of-scope is mismatch", function () {
  assert.deepEqual(
    resolveScopedTenantTags({
      companyTag: "CPG",
      tenantScope: { tenantTags: ["bf", "cpg"] },
    }),
    ["cpg"]
  );
  assert.deepEqual(
    resolveScopedTenantTags({
      companyTag: "yb",
      tenantScope: { tenantTags: ["bf", "cpg"] },
    }),
    [TENANT_SCOPE_MISMATCH]
  );
  assert.deepEqual(resolveScopedTenantTags({ companyTag: "yb" }), ["yb"]);
});

test("resolveScopedTenantTags: empty scope denies", function () {
  assert.throws(
    function () {
      resolveScopedTenantTags({ companyTag: null });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && (e as TenantAuthError).message === EMPTY_TENANT_SCOPE;
    }
  );
  assert.throws(
    function () {
      resolveScopedTenantTags({ companyTag: "", tenantTags: [], tenantScope: { tenantTags: ["", "  "] } });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError;
    }
  );
  assert.throws(
    function () {
      resolveScopedTenantTags({ companyTag: "all", tenantScope: { tenantTags: [] } });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError;
    }
  );
});

test("resolveNteTags treats 'all' as empty and denies before any tags are bound", function () {
  assert.throws(
    function () {
      resolveNteTags({ companyTag: "all" });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError && (e as TenantAuthError).message === EMPTY_TENANT_SCOPE;
    }
  );
  assert.throws(
    function () {
      resolveNteTags({ companyTag: "all", tenantScope: { tenantTags: ["", " "] } });
    },
    function (e: unknown) {
      return e instanceof TenantAuthError;
    }
  );
  assert.deepEqual(resolveNteTags({ companyTag: "all", tenantScope: { tenantTags: ["bf", "cpg"] } }), ["bf", "cpg"]);
});

test("scopeTagOpts drops PredictContext.scope so tsc accepts the call", function () {
  const opts = scopeTagOpts({
    companyTag: "yb",
    tenantScope: { tenantTags: ["yb"] },
    tenantTags: ["yb"],
  });
  assert.equal(opts.companyTag, "yb");
  assert.deepEqual(opts.tenantScope && opts.tenantScope.tenantTags, ["yb"]);
  assert.equal(Object.prototype.hasOwnProperty.call(opts, "scope"), false);
});

test("withScopedTenantTags copies resolved tags onto a loader query", function () {
  const q = withScopedTenantTags(
    { year: 2026, companyTag: null },
    { companyTag: null, tenantScope: { tenantTags: ["bf", "cpg"] } }
  );
  assert.deepEqual(q.tenantTags, ["bf", "cpg"]);
  assert.equal(q.companyTag, null);
});
